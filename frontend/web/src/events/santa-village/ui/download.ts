const JPEG_QUALITY = 0.92;

export const canvasToBlob = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject): void => {
    canvas.toBlob(
      (blob): void => {
        if (blob) resolve(blob);
        else reject(new Error('사진을 만들지 못했어요.'));
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });

export const downloadUrl = (url: string, filename: string): void => {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
};

export const downloadCanvas = (
  canvas: HTMLCanvasElement,
  filename: string,
): void => {
  void canvasToBlob(canvas).then((blob): void => {
    const url = URL.createObjectURL(blob);
    downloadUrl(url, filename);
    setTimeout((): void => URL.revokeObjectURL(url), 10_000);
  });
};
