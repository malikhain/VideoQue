interface LogoProps {
  size?: number;
  className?: string;
}

export default function Logo({ size = 40, className = '' }: LogoProps) {
  return (
    <img
      src="/logo.webp"
      alt="VideoQue neon microphone logo"
      width={size}
      height={size}
      className={`select-none object-contain ${className}`}
      style={{ width: size, height: 'auto' }}
    />
  );
}
