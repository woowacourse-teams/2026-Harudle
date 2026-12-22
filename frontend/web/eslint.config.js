import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import harudle from './eslint-rules/index.js';

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules', 'playwright-report', 'test-results'],
  },

  js.configs.recommended,

  ...tseslint.configs.recommended,

  {
    files: ['**/*.{ts,tsx}'],

    ...react.configs.flat.recommended,
    ...react.configs.flat['jsx-runtime'],

    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat['jsx-runtime'].rules,
      // Emotion의 css prop은 DOM 속성이 아니다.
      'react/no-unknown-property': ['error', { ignore: ['css'] }],
      '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
    },

    settings: {
      react: {
        version: 'detect',
      },
    },
  },

  {
    // tsconfig.json의 타입 검사 대상에 타입 정보가 필요한 규칙을 적용한다.
    files: ['src/**/*.{ts,tsx}', 'jest.setup.ts'],

    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },

    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },

  reactHooks.configs.flat.recommended,

  {
    // jest.mock 안에서 만드는 대역 컴포넌트에는 이름이 필요 없다.
    files: ['**/*.test.{ts,tsx}'],
    rules: { 'react/display-name': 'off' },
  },

  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { harudle },
    rules: {
      // 경고는 에이전트가 통과로 읽으므로 에러로 올린다.
      'react-hooks/exhaustive-deps': 'error',
      'harudle/eslint-disable-reason': 'error',
    },
  },

  {
    // 서비스 화면의 컨벤션. frontend/AGENTS.md가 패턴의 근거에서 뺀 코드와 테스트에는 적용하지 않는다.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/pages/landing/**',
      'src/pages/admin/**',
      'src/mocks/**',
      'src/events/**',
      // 실험이 끝나면 지울 코드.
      'src/pages/feed/guest-trial/**',
      'src/test/**',
      '**/*.test.{ts,tsx}',
    ],
    rules: {
      'harudle/api-request-state': 'error',
      'harudle/emotion-style-declaration': 'error',
      'harudle/export-default-identifier': 'error',
      'harudle/import-boundaries': 'error',
      'harudle/named-function-return-type': 'error',
      'harudle/no-raw-fetch': 'error',
      'harudle/no-unreviewed-observer': 'error',
      'harudle/page-folder-depth': 'error',
      'harudle/request-outside-ui': 'error',
      'harudle/storage-key-naming': [
        'error',
        {
          // 형식을 정하기 전에 배포된 키. 새 키는 여기에 추가하지 않는다.
          legacyValues: [
            'harudle:diary-content',
            'harudle:diary-generation-id',
            'harudle:diary-generation-toast-id',
            'harudle:app-download-sheet-shown-at',
            'harudle:patch-note-seen-version',
            'harudle.has-completed-oauth',
            'harudle.has-ever-logged-in',
            'harudle.push.deviceId',
            'harudle.last-login-provider',
            'harudle.login-attempt-provider',
            'harudle.login-return-path',
          ],
        },
      ],
      'harudle/styles-below-component': 'error',
      'harudle/theme-colors': 'error',
      'harudle/theme-palette-reference': 'error',
      // `as const`는 허용된다. 외부 값은 타입 가드로 좁힌다.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      'func-style': ['error', 'expression'],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@emotion/styled',
              message:
                '스타일만 입히려고 컴포넌트를 만들지 않는다. @emotion/react의 css와 css prop을 쓴다.',
            },
            {
              name: 'react',
              importNames: ['default'],
              message:
                "React 전체를 가져오지 않는다. 필요한 이름만 가져온다. 예: import { memo, useState } from 'react'",
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSIntersectionType',
          message:
            '교차 타입(&) 대신 interface extends로 확장한다. 예: interface FooProps extends BarProps { ... }',
        },
        {
          selector: 'TSEnumDeclaration',
          message: 'enum 대신 리터럴 유니온을 쓴다.',
        },
        {
          selector:
            'TSTypeReference[typeName.name=/^(FC|FunctionComponent)$/], TSTypeReference[typeName.right.name=/^(FC|FunctionComponent)$/]',
          message:
            'React.FC 대신 Props interface를 매개변수에 직접 지정한다. 예: const Foo = ({ label }: FooProps) => { ... }',
        },
      ],
    },
  },
);
