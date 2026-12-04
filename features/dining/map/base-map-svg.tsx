import { BASE_MAP_SVG } from "./base-map";
import { VIEWBOX } from "./geometry";

/**
 * The campus drawing under the halls. A server component, passed into
 * CampusMap as a prop, so the 25 KB of paths come in the HTML and never in
 * the browser's JavaScript.
 */
export function BaseMapSvg() {
  return (
    <svg
      viewBox={VIEWBOX}
      aria-hidden="true"
      className="absolute inset-0 size-full overflow-visible"
      dangerouslySetInnerHTML={{ __html: BASE_MAP_SVG }}
    />
  );
}
