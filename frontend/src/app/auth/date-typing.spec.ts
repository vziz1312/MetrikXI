import { shapeBirthDate } from './date-typing';

/** A box with a caret, edited one key at a time. "|" marks the caret. */
function box(start = '|') {
  let value = start.replace('|', '');
  let caret = start.indexOf('|');
  const edit = (typed: string, at: number, kind: string) => {
    ({ value, caret } = shapeBirthDate(value, typed, at, kind));
  };
  const api = {
    type(keys: string) {
      for (const key of keys) {
        edit(value.slice(0, caret) + key + value.slice(caret), caret + 1, 'insertText');
      }
      return api;
    },
    backspace(times = 1) {
      while (times--) {
        if (caret > 0) {
          edit(value.slice(0, caret - 1) + value.slice(caret), caret - 1, 'deleteContentBackward');
        }
      }
      return api;
    },
    del() {
      edit(value.slice(0, caret) + value.slice(caret + 1), caret, 'deleteContentForward');
      return api;
    },
    get shows() {
      return value.slice(0, caret) + '|' + value.slice(caret);
    },
  };
  return api;
}

const paste = (text: string, kind = 'insertFromPaste') =>
  shapeBirthDate('', text, text.length, kind).value;

describe('typing a birth date', () => {
  it('puts the slashes in as the digits arrive', () => {
    const t = box();
    const seen = [...'14032007'].map((key) => t.type(key).shows);
    expect(seen).toEqual([
      '1|',
      '14|',
      '14/0|',
      '14/03|',
      '14/03/2|',
      '14/03/20|',
      '14/03/200|',
      '14/03/2007|',
    ]);
  });

  it('keeps digits only', () => {
    expect(box().type('a1 4-x/0.3').shows).toBe('14/03|');
  });

  it('stops at 10 characters', () => {
    expect(box().type('1403200799').shows).toBe('14/03/2007|');
    expect(box('14/|03/2007').type('5').shows).toBe('14/|03/2007');
  });

  it('keeps the caret by its digit when editing in the middle', () => {
    expect(box('1|/03/2007').type('5').shows).toBe('15|/03/2007');
    expect(box('14/0|3/2007').backspace().type('1').shows).toBe('14/1|3/2007');
  });

  it('deletes back across both slashes from the end', () => {
    const t = box('14/03/2007|');
    expect(t.backspace(4).shows).toBe('14/03|');
    expect(t.backspace().shows).toBe('14/0|');
    expect(t.backspace().shows).toBe('14|');
    expect(t.backspace(2).shows).toBe('|');
  });

  it('takes the digit before a slash on Backspace just after it', () => {
    expect(box('14/|03/2007').backspace().shows).toBe('1|0/32/007');
  });

  it('takes the digit after a slash on Delete just before it', () => {
    expect(box('14|/03/2007').del().shows).toBe('14|/32/007');
  });

  it.each([
    ['14032007', '14/03/2007'],
    ['14/03/2007', '14/03/2007'],
    [' 14/03/2007 ', '14/03/2007'],
    [' 14032007 ', '14/03/2007'],
    ['14/032007', '14/03/2007'], // the year pasted after typing 1403
  ])('reads a paste of %j as %s', (text, value) => {
    expect(paste(text)).toBe(value);
  });

  it.each(['2007-03-14', '2007/03/14', '4/3/2007', '14.03.2007', '14/3/2007'])(
    'leaves a paste of %j as it is, to be refused',
    (text) => {
      expect(paste(text)).toBe(text);
      expect(paste(text, '')).toBe(text); // filled in by the browser
    },
  );

  it('never holds more than 10 characters after a paste', () => {
    expect(paste('14 March 2007')).toBe('14 March 2');
    expect(paste('140320071234')).toBe('1403200712');
  });

  it('lets a refused paste be corrected without mangling it', () => {
    const t = box('2007-03-14|');
    expect(t.backspace().shows).toBe('2007-03-1|');
    expect(t.backspace(9).shows).toBe('|');
    expect(t.type('14032007').shows).toBe('14/03/2007|');
  });
});
