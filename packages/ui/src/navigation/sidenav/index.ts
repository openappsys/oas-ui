import { OASSidenav } from './oas-sidenav.js'
import { renderSidenavHtml, renderSidenavStyleTag, SIDENAV_STYLE } from './render.js'

if (!customElements.get('oas-sidenav')) {
  customElements.define('oas-sidenav', OASSidenav)
}

export { OASSidenav }
export { renderSidenavHtml, renderSidenavStyleTag, SIDENAV_STYLE }
export type { SidenavItem } from './render.js'
