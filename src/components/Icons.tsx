export function Icon({ name, size = 20 }: { name: 'play' | 'stop' | 'arrow' | 'location' | 'refresh' | 'shield' | 'ghost' | 'monitor' | 'close'; size?: number }) {
  const paths = {
    play: <path d="M7 4v16l14-8z" fill="currentColor" stroke="none" />,
    stop: <rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor" stroke="none" />,
    arrow: <><path d="M5 19 19 5M5 5h14v14" /></>,
    location: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 7a7 7 0 0 1 11-2l3 3M4 16l3 3a7 7 0 0 0 11-2" /></>,
    shield: <path d="M12 3c3 2 5 2 8 2v7c0 5-8 9-8 9s-8-4-8-9V5c3 0 5 0 8-2Z" />,
    ghost: <><path d="M4 19c-2-5 1-15 8-16 7-1 11 7 8 13-1 2-3 3-5 1-2 4-4 4-5 1-3 4-5 4-6 1Z" fill="currentColor" stroke="none" /><ellipse cx="13" cy="10" rx="1" ry="2" fill="#182019" stroke="none" /><ellipse cx="17" cy="9.5" rx="1" ry="2" fill="#182019" stroke="none" /></>,
    monitor: <><rect x="3" y="4" width="18" height="13" rx="1" /><path d="M1 21h22M9 17v4m6-4v4" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function Orbit({ active }: { active: boolean }) {
  return <div className={`orbit ${active ? 'active' : ''}`} aria-hidden="true"><span /><span /><span /><i /></div>;
}
