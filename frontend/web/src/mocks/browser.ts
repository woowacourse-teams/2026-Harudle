import { adminModerationHandlers } from './adminModerationHandlers';
import { adminPostcardHandlers } from './adminPostcardHandlers';
import { setupWorker } from 'msw/browser';
import { guestTrialHandlers } from './guestTrialHandlers';
import { guestFeedTrialHandlers } from './guestFeedTrialHandlers';
import { handlers } from './handlers';
import { feedHandlers } from './feedHandlers';
import { blockHandlers } from './blockHandlers';
import { characterHandlers } from './characterHandlers';
import { profileHandlers } from './profileHandlers';
import { notificationHandlers } from './notificationHandlers';
import { villageHandlers } from '../events/santa-village/mocks/villageHandlers';

export const worker = setupWorker(
  ...villageHandlers,
  ...adminModerationHandlers,
  ...adminPostcardHandlers,
  ...guestFeedTrialHandlers,
  ...handlers,
  ...guestTrialHandlers,
  ...feedHandlers,
  ...blockHandlers,
  ...characterHandlers,
  ...notificationHandlers,
  ...profileHandlers,
);
