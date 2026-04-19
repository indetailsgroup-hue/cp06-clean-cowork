import { describe, expect, it } from 'vitest';
import {
  CP06_TRIANGLE_TEST_PROTOCOL_PATH,
  isCp06TriangleTestProtocolPath,
} from './Cp06TriangleTestProtocolPage';

describe('isCp06TriangleTestProtocolPath', () => {
  it('matches the exact CP-06 protocol path', () => {
    expect(isCp06TriangleTestProtocolPath(CP06_TRIANGLE_TEST_PROTOCOL_PATH)).toBe(true);
  });

  it('accepts the same path with a trailing slash', () => {
    expect(isCp06TriangleTestProtocolPath(`${CP06_TRIANGLE_TEST_PROTOCOL_PATH}/`)).toBe(true);
  });

  it('rejects unrelated paths', () => {
    expect(isCp06TriangleTestProtocolPath('/')).toBe(false);
    expect(isCp06TriangleTestProtocolPath('/protocols/other')).toBe(false);
  });
});