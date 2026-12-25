"""Private native CPU baseline. No server, no uploaded text or voice samples."""
import argparse
import array
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import wave
from datetime import datetime

TEXTS = {
    "spanish": "¿Otra nota de voz de cinco minutos? Si ahora no puedes escucharla, te enseño cómo convertirla en texto completamente gratis con Convert My File Pro. Selecciona tu archivo, inicia la transcripción y descarga el resultado directamente en tu dispositivo.",
    "english": "Another five-minute voice message? If you can't listen to it right now, I'll show you how to turn it into text completely free with Convert My File Pro. Select your file, start the transcription, and download the result directly to your device.",
}
DEFAULT_VOICES = {"spanish": "lola", "english": "alba"}

def pcm16(values):
    out = array.array("h")
    for value in values:
        s = float(value)
        if not math.isfinite(s):
            s = 0.0
        s = max(-1.0, min(1.0, s))
        out.append(round(s * (32768 if s < 0 else 32767)))
    if sys.byteorder != "little":
        out.byteswap()
    return out.tobytes()

def validate_reference(path):
    if path.suffix.lower() != ".wav" or not path.is_file():
        raise ValueError("La muestra debe ser un WAV local.")
    with wave.open(str(path), "rb") as wav:
        duration = wav.getnframes() / wav.getframerate()
        if not 3 <= duration <= 15:
            raise ValueError("La muestra debe durar 3–15 s; recomendamos 8–10 s.")
    return duration

def peak_memory_mib():
    if os.name == "nt":
        try:
            import ctypes
            from ctypes import wintypes
            class Counters(ctypes.Structure):
                _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
                    (name, ctypes.c_size_t) for name in (
                        "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                        "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage",
                        "QuotaNonPagedPoolUsage", "PagefileUsage", "PeakPagefileUsage")]
            info = Counters()
            info.cb = ctypes.sizeof(info)
            kernel = ctypes.WinDLL("kernel32", use_last_error=True)
            kernel.GetCurrentProcess.restype = wintypes.HANDLE
            psapi = ctypes.WinDLL("psapi", use_last_error=True)
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
            psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
            if psapi.GetProcessMemoryInfo(kernel.GetCurrentProcess(), ctypes.byref(info), info.cb):
                return round(info.PeakWorkingSetSize / 1048576, 1)
        except (OSError, AttributeError):
            return None
    else:
        try:
            import resource
            peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            return round(peak / (1048576 if sys.platform == "darwin" else 1024), 1)
        except (ImportError, OSError):
            return None

def write_stream(path, rate, chunks, clock=time.perf_counter):
    start = clock()
    first = None
    samples = 0
    partial = path.with_suffix(".partial.wav")
    try:
        with wave.open(str(partial), "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(rate)
            for values in chunks:
                raw = pcm16(values)
                if not raw:
                    continue
                if first is None:
                    first = clock() - start
                out.writeframes(raw)
                samples += len(raw) // 2
            if not samples:
                raise RuntimeError("El modelo no devolvió audio.")
        partial.replace(path)
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    seconds = clock() - start
    duration = samples / rate
    return {"generation_seconds": round(seconds, 3), "first_audio_seconds": round(first, 3),
            "audio_duration_seconds": round(duration, 3), "sample_rate": rate,
            "realtime_multiple": round(duration / seconds, 3) if seconds else None}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--language", choices=TEXTS, default="spanish")
    p.add_argument("--text-file", type=Path, help="Texto UTF-8 local; si se omite usa el guion de prueba.")
    p.add_argument("--own-voice", type=Path, help="WAV local propio o autorizado.")
    p.add_argument("--consent", action="store_true", help="Confirmas autorización expresa para sintetizar esta voz.")
    p.add_argument("--repeat", type=int, default=2, choices=range(1, 6), metavar="1..5")
    p.add_argument("--mp3", action="store_true", help="Exportar también MP3 mediante ffmpeg si ya está instalado.")
    args = p.parse_args()
    if args.own_voice and not args.consent:
        p.error("--own-voice requiere --consent.")
    if args.own_voice:
        try:
            validate_reference(args.own_voice)
        except (ValueError, wave.Error) as e:
            p.error(str(e))
    text = args.text_file.read_text(encoding="utf-8-sig").strip() if args.text_file else TEXTS[args.language]
    if not text or len(text) > 10000:
        p.error("El texto debe tener entre 1 y 10000 caracteres.")
    t0 = time.perf_counter()
    from pocket_tts import TTSModel
    imported = time.perf_counter()
    print("Cargando modelo oficial (la primera vez descarga pesos)...", flush=True)
    model = TTSModel.load_model(language=args.language)
    loaded = time.perf_counter()
    voice = str(args.own_voice.resolve()) if args.own_voice else DEFAULT_VOICES[args.language]
    state = model.get_state_for_audio_prompt(voice)
    conditioned = time.perf_counter()
    output_dir = Path(__file__).parent / "results" / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    output_dir.mkdir(parents=True, exist_ok=False)
    report = {"engine": "Pocket TTS 4.0.1", "language": args.language,
              "voice_type": "authorized_reference" if args.own_voice else "builtin",
              "characters": len(text), "import_seconds": round(imported-t0, 3),
              "model_load_seconds": round(loaded-imported, 3),
              "voice_condition_seconds": round(conditioned-loaded, 3), "runs": []}
    ffmpeg = shutil.which("ffmpeg") if args.mp3 else None
    for run in range(1, args.repeat + 1):
        output = output_dir / f"locucion-IA-{args.language}-{run}.wav"
        print(f"Generación {run}/{args.repeat}...", flush=True)
        def generate():
            for chunk in model.generate_audio_stream(state, text):
                yield chunk.detach().cpu().flatten().tolist()
        metrics = write_stream(output, int(model.sample_rate), generate())
        metrics["peak_process_memory_mib"] = peak_memory_mib()
        metrics["wav_bytes"] = output.stat().st_size
        metrics["wav"] = output.name
        if ffmpeg:
            mp3 = output.with_suffix(".mp3")
            completed = subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-i", str(output),
                "-codec:a", "libmp3lame", "-b:a", "128k", "-metadata", "comment=AI-generated speech", str(mp3)], check=False)
            if completed.returncode == 0:
                metrics["mp3"] = mp3.name
                metrics["mp3_bytes"] = mp3.stat().st_size
            else:
                mp3.unlink(missing_ok=True)
                metrics["mp3_note"] = "Falló FFmpeg; WAV conservado."
        elif args.mp3:
            metrics["mp3_note"] = "FFmpeg no está en PATH; convierte el WAV con ConvertMyFilePro local."
        report["runs"].append(metrics)
        (output_dir / "metrics.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(metrics, ensure_ascii=False), flush=True)
    print(f"Resultados privados: {output_dir}")

if __name__ == "__main__":
    main()
