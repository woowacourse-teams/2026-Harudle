// 모달 대화 상자 밖의 글은 선택할 수 없어서, 방금 누른 단추가 있는 대화 상자 안에 임시 입력란을 둔다.
const copyWithCommand = (text: string): boolean => {
  const host = document.activeElement?.closest('dialog') ?? document.body;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.position = 'fixed';
  field.style.top = '0';
  field.style.opacity = '0';
  host.append(field);
  try {
    field.select();
    field.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
  }
};

// 앱 웹뷰처럼 클립보드 API가 없거나 막힌 곳에서는 예전 복사 명령으로 한 번 더 시도한다.
export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyWithCommand(text);
  }
};
