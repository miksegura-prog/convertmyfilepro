import struct
import tempfile
import unittest
import wave
from pathlib import Path
from benchmark import pcm16, validate_reference, write_stream

class TestAudio(unittest.TestCase):
    def test_pcm16_clamp(self):
        self.assertEqual(struct.unpack("<4h", pcm16([-2, 0, 1, float("nan")])), (-32768, 0, 32767, 0))
    def test_stream_wav(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td)/"test.wav"
            metrics = write_stream(out, 24000, iter([[-1, 0], [1]]))
            with wave.open(str(out), "rb") as wav:
                self.assertEqual((wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes()), (1, 2, 24000, 3))
                self.assertEqual(struct.unpack("<3h", wav.readframes(3)), (-32768, 0, 32767))
            self.assertEqual(metrics["sample_rate"], 24000)
    def test_no_partial_on_cancel(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td)/"test.wav"
            def interrupted():
                yield [0.1]
                raise KeyboardInterrupt
            with self.assertRaises(KeyboardInterrupt):
                write_stream(out, 24000, interrupted())
            self.assertFalse(out.exists())
            self.assertFalse(out.with_suffix(".partial.wav").exists())
    def test_reference_duration(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td)/"test.wav"
            with wave.open(str(out), "wb") as wav:
                wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(8000)
                wav.writeframes(b"\0\0" * 8000 * 8)
            self.assertEqual(validate_reference(out), 8)
if __name__ == "__main__":
    unittest.main()
