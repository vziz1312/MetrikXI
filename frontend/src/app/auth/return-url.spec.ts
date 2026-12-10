import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('keeps a path inside the app, with its query', () => {
    expect(safeReturnUrl('/open-talent?name=silva')).toBe('/open-talent?name=silva');
    expect(safeReturnUrl('/open-talent/profile')).toBe('/open-talent/profile');
  });

  it('cuts off the fragment', () => {
    expect(safeReturnUrl('/reset-password#token=abc')).toBe('/reset-password');
  });

  it.each([
    'https://evil.example/',
    'http://evil.example',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    'data:text/html,x',
    ' /open-talent',
    '/\t/evil.example',
    'open-talent',
    '',
    '/ok\nnext',
  ])('sends %j to Home', (value) => {
    expect(safeReturnUrl(value)).toBe('/');
  });

  it('sends anything that is not text to Home', () => {
    for (const value of [null, undefined, 3, ['/a'], {}]) expect(safeReturnUrl(value)).toBe('/');
  });
});
