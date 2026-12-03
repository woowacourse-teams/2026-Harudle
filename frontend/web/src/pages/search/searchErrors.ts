import { RequestError } from '../../shared/api';
import { ERROR_MESSAGES } from '../../shared/errorMessage';

export const getSearchErrorMessage = (error: unknown): string => {
  if (!(error instanceof RequestError)) {
    return ERROR_MESSAGES.FEED_SEARCH_FETCH_FAILED;
  }
  return error.message;
};
