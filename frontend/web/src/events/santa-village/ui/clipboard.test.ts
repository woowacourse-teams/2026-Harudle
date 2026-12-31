import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { copyText } from './clipboard';

const writeText = jest.fn<(text: string) => Promise<void>>();
const execCommand = jest.fn<(command: string) => boolean>();

Object.defineProperty(navigator, 'clipboard', {
  configurable: true,
  value: { writeText },
});
Object.defineProperty(document, 'execCommand', {
  configurable: true,
  value: execCommand,
});

afterEach((): void => {
  writeText.mockReset();
  execCommand.mockReset();
});

describe('글 복사', () => {
  it('클립보드 API로 복사되면 성공한다', async () => {
    writeText.mockResolvedValue();

    await expect(copyText('마을 주소')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('마을 주소');
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('클립보드 API가 막히면 같은 글을 골라 복사 명령으로 복사한다', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    let selected = '';
    execCommand.mockImplementation((): boolean => {
      const field = document.querySelector('textarea');
      if (field)
        selected = field.value.slice(field.selectionStart, field.selectionEnd);
      return true;
    });

    await expect(copyText('마을 주소')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(selected).toBe('마을 주소');
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('복사 명령도 실패하면 실패한다', async () => {
    writeText.mockRejectedValue(new Error('NotAllowedError'));
    execCommand.mockReturnValue(false);

    await expect(copyText('마을 주소')).resolves.toBe(false);
  });
});
