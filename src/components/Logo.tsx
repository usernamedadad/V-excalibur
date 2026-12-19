import Image from "next/image";
import './Logo.css';

interface LogoProps {
  size?: number;
  className?: string;
  onClick?: () => void;
}

export default function Logo({ size = 40, className = "", onClick }: LogoProps) {
  return (
    <span
      className={`brand-logo inline-grid shrink-0 place-items-center ${className}`}
      style={{ width: size, height: size }}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      aria-label="V-Excalibur"
    >
      <Image src="/brand/v-excalibur-blue.svg" width={size} height={size} style={{width:size,height:size}} alt="" aria-hidden="true" priority />
    </span>
  );
}
