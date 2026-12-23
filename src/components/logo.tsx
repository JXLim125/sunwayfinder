import Link from "./link";

export function Logo({ href }: { href: string }) {
  return (
    <Link menu href={href} className="logo" translate="no">
      <svg width="40" height="40" viewBox="0 0 32 32" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {/* mark */}
        <g stroke="#1D1B18">
        <path d="M15.3 5V3.5A2 2 0 0 1 19.3 3.5" strokeWidth="3" />
        <path d="M15.3 5V3.5A2 2 0 0 1 19.3 3.5" stroke="#E4573D" strokeWidth="0.9" />
        <path d="M16 14V23" strokeWidth="1.6" />
        <path d="M22.8 12L25.1 3L28 1.5L30.5 4.5L28.9 6.3L29.9 8.3L28.2 9.8L28.5 12.2A5.7 5.7 0 1 1 22.8 12Z" fill="#F8C644" />
        <path d="M7.2 13.6C7.2 8.2 10.7 4.7 15.5 4.7C20.3 4.7 23.8 8.2 23.8 13.6Q21.7 12.3 20.1 14.1Q15.5 12.5 10.9 14.1Q9.3 12.3 7.2 13.6Z" fill="#2C6F5A" />
        <path d="M10.9 14.1C10.9 9.5 12.6 6.3 15.5 4.9C18.4 6.3 20.1 9.5 20.1 14.1Q15.5 12.5 10.9 14.1Z" fill="#E4573D" />
        <path d="M2.4 23L0.9 14A1.4 1.4 0 0 1 2 12.4L10 11A1.4 1.4 0 0 1 11.6 12.2L13.4 23Z" fill="#E4573D" />
        <rect x="0.8" y="22.2" width="30.4" height="9" rx="1.8" fill="#17503F" />
        <circle cx="16" cy="26.7" r="1.9" fill="#F8C644" />
        <path d="M5.9 19.5Q7.7 21 9.2 18.9M23.9 19.6Q25.3 21.2 27.2 19.9" strokeWidth="1.2" />
        </g>
        <g fill="#1D1B18"><circle cx="4.8" cy="17.2" r="1.05" /><circle cx="9.2" cy="16.4" r="1.05" /><circle cx="13.7" cy="9.3" r="0.95" /><circle cx="17.3" cy="9.3" r="0.95" /><circle cx="23.5" cy="17" r="1.05" /><circle cx="27.9" cy="17.7" r="1.05" /><path d="M13.7 10.9H17.3A1.8 1.7 0 0 1 13.7 10.9Z" /></g>
      </svg>
      SunwayFinder
    </Link>
  );
}
