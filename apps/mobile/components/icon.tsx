// The website's line icons (24×24, stroked). Decorative: put a label on the
// button around one.
import Svg, { Path } from "react-native-svg";

const PATHS = {
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"],
  search: ["M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0", "m20 20-4-4"],
  menus: ["M7 3v18", "M4 3v5a3 3 0 0 0 6 0V3", "M17 21V3c-2.2 0-4 2.5-4 6.5 0 2.5 1.5 4 4 4"],
  person: ["M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0", "M4 21a8 8 0 0 1 16 0"],
  bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
  more: ["M4 6h16M4 12h16M4 18h16"],
  dots: ["M5 12h.01M12 12h.01M19 12h.01"],
  close: ["M6 6l12 12M18 6 6 18"],
  back: ["m15 5-7 7 7 7"],
  forward: ["m9 5 7 7-7 7"],
  up: ["M12 19V5M6 11l6-6 6 6"],
  down: ["m5 9 7 7 7-7"],
  plus: ["M12 5v14M5 12h14"],
  minus: ["M5 12h14"],
  check: ["m5 12.5 4.5 4.5L19 7.5"],
  heart: ["M12 20.5S3.5 15.4 3.5 9.3A4.8 4.8 0 0 1 12 6.6a4.8 4.8 0 0 1 8.5 2.7c0 6.1-8.5 11.2-8.5 11.2Z"],
  comment: ["M20.5 11.5a8 8 0 0 1-8.5 8 9.5 9.5 0 0 1-3.6-.700L3.5 20.5l1.6-4.3A7.7 7.7 0 0 1 3.5 11.5a8 8 0 0 1 8.5-8 8 8 0 0 1 8.5 8Z"],
  bookmark: ["M6 4.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V5.5a1 1 0 0 1 1-1Z"],
  share: ["M12 15V3.5M7.5 7.5 12 3l4.5 4.5", "M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"],
  camera: ["M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z", "M15.5 13.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0"],
  photo: ["M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z", "m4 17 5-5 4 4 3-3 4 4", "M9.5 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0"],
  warning: ["M12 4 2.8 19.5h18.4L12 4Z", "M12 10v4.5M12 17h.01"],
  presets: ["M12 4 3 8.5l9 4.5 9-4.5L12 4Z", "m3 12.5 9 4.5 9-4.5", "m3 16.5 9 4.5 9-4.5"],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, color, fill = "none", strokeWidth = 1.6 }: {
  name: IconName; size?: number; color: string; fill?: string; strokeWidth?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color}
      strokeWidth={name === "dots" ? 2.6 : strokeWidth} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {PATHS[name].map((d) => <Path key={d} d={d} />)}
    </Svg>
  );
}
