export interface Panel {
  id: string;
  panelNumber: number;
  description: string; // Scene description for the script
  imagePrompt: string; // Specific prompt for this panel segment
  dialogue: string; // What characters say
}

export interface Page {
  id: string;
  pageNumber: number;
  panels: Panel[];
  // Image is now stored at the Page level, representing a 4-panel comic page
  imageUrl?: string;
  isLoading?: boolean;
}

export interface MangaStory {
  id: string;
  title: string;
  topic: string;
  createdAt: number;
  pages: Page[];
  isComplete: boolean; 
}

export enum AppState {
  HOME = 'HOME',
  GENERATING_SCRIPT = 'GENERATING_SCRIPT',
  EDITING_STORYBOARD = 'EDITING_STORYBOARD',
  READING = 'READING',
  HISTORY = 'HISTORY'
}