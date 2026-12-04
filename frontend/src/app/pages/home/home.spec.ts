import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Home } from './home';

function render() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  const fixture = TestBed.createComponent(Home);
  fixture.detectChanges();
  return { fixture, page: fixture.nativeElement as HTMLElement };
}

describe('Home', () => {
  it('has two doors that both lead to registration', () => {
    const { page } = render();
    const doors = Array.from(page.querySelectorAll('.door'), (door) => [
      door.querySelector('h2')?.textContent,
      door.querySelector('a')?.getAttribute('href'),
    ]);
    expect(doors).toEqual([
      ['I scout', '/register'],
      ['I play', '/register'],
    ]);
  });

  it('shows no statistics: the only number is the age limit', () => {
    const { page } = render();
    const text = page.querySelector('.mx-page')!.textContent!;
    expect(text.match(/\d+/g)).toEqual(['18']);
  });

  it('can pause and restart the moving banner', () => {
    const { fixture, page } = render();
    const button = page.querySelector<HTMLButtonElement>('.ticker__pause')!;

    button.click();
    fixture.detectChanges();
    expect(page.querySelector('.ticker')?.classList).toContain('ticker--paused');
    expect(button.textContent).toContain('Play');

    button.click();
    fixture.detectChanges();
    expect(page.querySelector('.ticker')?.classList).not.toContain('ticker--paused');
  });
});
