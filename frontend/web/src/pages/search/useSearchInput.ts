import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toNextSearchState } from './searchHistory';

const useSearchInput = (q: string) => {
  const [value, setValue] = useState(q);
  const [prevValue, setPrevValue] = useState(q); // 뒤로가기 시 쿼리 파라미터와 Input을 동기화 시키는 용도
  const navigate = useNavigate();
  const location = useLocation();

  if (q !== prevValue) {
    setValue(q);
    setPrevValue(q);
  }

  const clear = (): void => {
    setValue('');
  };

  const change = (nextQuery: string): void => {
    setValue(nextQuery);
  };

  const submit = (q: string): void => {
    if (q.trim() === '') return;
    setPrevValue(q);
    const params = new URLSearchParams({ q });
    setValue(q);
    navigate(`/search?${params.toString()}`, {
      state: toNextSearchState(location.state),
    });
  };

  return { value, change, clear, submit };
};

export default useSearchInput;
