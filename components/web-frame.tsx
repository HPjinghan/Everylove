/**
 * 网页版的手机框（D-278）：只有网页有，实现在同名的 web-frame.web.tsx（两份都得是 .tsx，见 maps.tsx）。
 * App（iOS）永远不套框。
 */

export const shouldFrame = false;

export function WebPhoneFrame() {
  return null;
}
