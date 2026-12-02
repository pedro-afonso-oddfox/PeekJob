// Matchers do DOM (toBeInTheDocument, toHaveAttribute…) para os testes de componentes (jsdom)
import * as matchers from '@testing-library/jest-dom/matchers';
import { cleanup } from '@testing-library/react';
import { afterEach, expect } from 'vitest';
import { clearRecent } from '../src/api/http';

expect.extend(matchers);
afterEach(() => {
  cleanup();
  clearRecent(); // pesquisas guardadas em memória não passam de um teste para o outro
});
