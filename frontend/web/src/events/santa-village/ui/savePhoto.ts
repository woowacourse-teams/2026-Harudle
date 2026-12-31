import { requestNativeImage } from '../../../pages/diary-detail/nativeImage';
import { isNativeApp } from '../../../shared/bridge';
import { uploadPhoto } from '../api/villageApi';
import { SANTA_VILLAGE_COPY } from '../copy';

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

const download = (photo: Blob, filename: string): void => {
  const url = URL.createObjectURL(photo);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout((): void => URL.revokeObjectURL(url), 10_000);
};

// 앱 웹뷰는 내려받기를 처리하지 않고, 앱은 https 주소의 사진만 사진첩에 저장한다. 그래서 앱에서는 사진을 올려 받은 주소를 앱에 넘긴다.
export const savePhoto = async (
  photo: Blob,
  filename: string,
): Promise<void> => {
  if (!isNativeApp()) {
    download(photo, filename);
    return;
  }
  let imageUrl: string;
  try {
    ({ imageUrl } = await uploadPhoto(photo));
  } catch {
    throw new Error(SANTA_VILLAGE_COPY.error.photoSave);
  }
  await requestNativeImage('image.save', imageUrl);
};

// 저장하다 난 오류는 모두 사람에게 보여 줄 문구를 담고 있다.
export const photoSaveFailure = (error: unknown): string =>
  error instanceof Error ? error.message : SANTA_VILLAGE_COPY.error.photoSave;
