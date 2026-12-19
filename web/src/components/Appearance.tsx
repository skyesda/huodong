import { useLayoutEffect, useState } from 'react';
import { Icon } from './Icons';
const modes = ['浅色', '深色', '跟随系统'];
const key = 'eventdraft.appearance';
function initial() {
  try {
    return Math.max(0, modes.indexOf(localStorage.getItem(key) || '跟随系统'));
  } catch {
    return 2;
  }
}
export function Appearance({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState(initial);
  useLayoutEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    function apply() {
      document.documentElement.dataset.appearance = mode === 1 || (mode === 2 && media.matches) ? 'dark' : 'light';
    }
    function sync() {
      setMode(initial());
    }
    apply();
    media.addEventListener('change', apply);
    window.addEventListener('storage', sync);
    window.addEventListener('appearance', sync);
    return () => {
      media.removeEventListener('change', apply);
      window.removeEventListener('storage', sync);
      window.removeEventListener('appearance', sync);
    };
  }, [mode]);
  return (
    <div className={'appearance' + (compact ? ' compact' : '')} role="group" aria-label="界面外观">
      {modes.map((name, i) => (
        <button
          type="button"
          key={name}
          onClick={() => {
            setMode(i);
            try {
              localStorage.setItem(key, name);
              window.dispatchEvent(new Event('appearance'));
            } catch {}
          }}
          aria-label={name + '模式'}
          aria-pressed={mode === i}
          title={name + '模式'}
        >
          {i < 2 && <Icon size={14} name={i === 0 ? 'sun' : 'moon'} />}
          {(!compact || i === 2) && (i === 2 ? '自动' : name)}
        </button>
      ))}
    </div>
  );
}
