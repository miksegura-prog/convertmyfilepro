// Published videos only. Add each new tutorial here once it is public.
export interface VideoTutorial {
  toolId: string;
  toolPath: string;
  titleKey: string;
  descriptionKey: string;
  languageKey: string;
  duration: string;
  videoUrl: string;
  shortUrl?: string;
}

export const videoTutorials: VideoTutorial[] = [
  {
    toolId: 'wav-to-mp3',
    toolPath: '/wav-to-mp3',
    titleKey: 'tutorials.wavTitle',
    descriptionKey: 'tutorials.wavDescription',
    languageKey: 'tutorials.spanish',
    duration: '2:50',
    videoUrl: 'https://www.youtube.com/watch?v=BU6rHcZCUQY',
    shortUrl: 'https://www.youtube.com/watch?v=xAtTKuKAWUc',
  },
];
