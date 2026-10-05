import logo from '@/assets/brand/arcadia-logo.png';

/** ArcadIA wordmark (Figma "Logo-02"). Source image is 660×202 (2× of 330×101). */
export function Logo({ height = 40 }: { height?: number }) {
  return <img src={logo} alt="ArcadIA" height={height} width={Math.round((height * 660) / 202)} style={{ display: 'block' }} />;
}
