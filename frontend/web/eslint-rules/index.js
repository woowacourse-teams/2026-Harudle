import { importBoundaries, pageFolderDepth } from './boundaries.js';
import { eslintDisableReason } from './comments.js';
import {
  exportDefaultIdentifier,
  namedFunctionReturnType,
} from './components.js';
import {
  apiRequestState,
  noRawFetch,
  noUnreviewedObserver,
  requestOutsideUi,
  storageKeyNaming,
} from './requests.js';
import {
  emotionStyleDeclaration,
  stylesBelowComponent,
  themeColors,
  themePaletteReference,
} from './styling.js';

// 하루들 웹의 컨벤션을 검사하는 로컬 규칙. 규칙마다 에러 메시지에 고치는 방법을 적는다.
const harudle = {
  rules: {
    'api-request-state': apiRequestState,
    'emotion-style-declaration': emotionStyleDeclaration,
    'eslint-disable-reason': eslintDisableReason,
    'export-default-identifier': exportDefaultIdentifier,
    'import-boundaries': importBoundaries,
    'named-function-return-type': namedFunctionReturnType,
    'no-raw-fetch': noRawFetch,
    'no-unreviewed-observer': noUnreviewedObserver,
    'page-folder-depth': pageFolderDepth,
    'request-outside-ui': requestOutsideUi,
    'storage-key-naming': storageKeyNaming,
    'styles-below-component': stylesBelowComponent,
    'theme-colors': themeColors,
    'theme-palette-reference': themePaletteReference,
  },
};

export default harudle;
