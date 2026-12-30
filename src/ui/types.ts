export type PaperBackground =
  | 'dark-dotted'
  | 'dark-grid'
  | 'light-plain'
  | 'checkerboard';

export type CopyStatus = 'idle' | 'copying' | 'copied' | 'error';

export interface UiNotice {
  readonly kind: 'info' | 'error';
  readonly message: string;
}
