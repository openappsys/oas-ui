import '@oas-ui/i18n/registry'
// 全量入口自动注册内置图标集（保持 icon="..." 开箱即用）；按需引入单个组件的消费方
// 若使用内置图名，需自行 `import '@oas-ui/icons/register'` 一次（见 docs）。
import '@oas-ui/icons/register'

// 唯一透传的 registry API：CDN IIFE 场景切语言用（中文 `setLocale('zh-CN')`；英文动态 import
// 同版本纯数据 `@oas-ui/i18n/dist/en.js` 后 `setLocale(module.default)`）。其余 registry API
// （loadLocale/t/onLocaleChange/registerLocale…）不进导出面——CDN 消费方走 OASUI.setLocale 单一入口。
export { setLocale } from '@oas-ui/i18n/registry'

import './basic/button/index.js'
import './basic/icon/index.js'
import './basic/tag/index.js'
import './basic/badge/index.js'
import './basic/space/index.js'
import './basic/divider/index.js'
import './basic/link/index.js'
import './basic/typography/index.js'
import './basic/button-group/index.js'
import './basic/label/index.js'
import './basic/kbd/index.js'
import './basic/visually-hidden/index.js'
export { OASButton } from './basic/button/oas-button.js'
export type { ButtonType, ButtonSize, ButtonVariant, ButtonHtmlType } from './basic/button/oas-button.js'
export { OASIcon, registerIcon, registerIconAlias, registerIconLibrary, lookupIcon } from './basic/icon/oas-icon.js'
export type { IconLibraryOptions } from './basic/icon/oas-icon.js'
export { OASTag } from './basic/tag/oas-tag.js'
export type { TagType, TagSize, TagVariant, TagPresetColor } from './basic/tag/oas-tag.js'
export { OASTagGroup } from './basic/tag/oas-tag-group.js'
export { OASBadge } from './basic/badge/oas-badge.js'
export { OASSpace } from './basic/space/oas-space.js'
export type {
  SpaceDirection,
  SpaceSize,
  SpaceAlign,
  SpaceJustify,
} from './basic/space/oas-space.js'
export { OASCompact } from './basic/space/oas-compact.js'
export { OASDivider } from './basic/divider/oas-divider.js'
export type { DividerDirection, DividerPosition } from './basic/divider/oas-divider.js'
export { OASLink } from './basic/link/oas-link.js'
export type { LinkType } from './basic/link/oas-link.js'
export { OASText, OASTitle, OASParagraph } from './basic/typography/oas-typography.js'
export type { TextType } from './basic/typography/oas-typography.js'
export { OASButtonGroup } from './basic/button-group/oas-button-group.js'
export { OASButtonGroupSeparator } from './basic/button-group/oas-button-group-separator.js'
export { OASLabel } from './basic/label/oas-label.js'
export { OASKbd } from './basic/kbd/oas-kbd.js'
export { OASVisuallyHidden } from './basic/visually-hidden/oas-visually-hidden.js'

import './layout/scroll-area/index.js'
import './layout/flex/index.js'
import './layout/splitter/index.js'
import './layout/layout/index.js'
import './layout/grid/index.js'
import './layout/sidebar/index.js'
import './layout/container/index.js'
import './layout/aspect-ratio/index.js'
import './layout/masonry/index.js'
import './layout/safe-area/index.js'
import './layout/status-bar/index.js'
export { OASScrollArea } from './layout/scroll-area/oas-scroll-area.js'
export { OASFlex } from './layout/flex/oas-flex.js'
export { OASSplitter } from './layout/splitter/oas-splitter.js'
export { OASLayout, OASHeader, OASSider, OASContent, OASFooter } from './layout/layout/index.js'
export { OASGrid, OASGridItem } from './layout/grid/index.js'
export {
  OASSidebar,
  OASSidebarItem,
  OASSidebarDivider,
  type SidebarItem,
  type SidebarLabelRenderer,
} from './layout/sidebar/index.js'
export { OASContainer } from './layout/container/index.js'
export { OASAspectRatio } from './layout/aspect-ratio/index.js'
export { OASMasonry, type MasonryItem } from './layout/masonry/oas-masonry.js'
export { OASSafeArea } from './layout/safe-area/oas-safe-area.js'
export { OASStatusBar } from './layout/status-bar/oas-status-bar.js'

import './workbench/titlebar/index.js'
import './workbench/statusbar/index.js'
import './workbench/inspector/index.js'
import './workbench/action-bar/index.js'
import './workbench/floating-panel/index.js'
export {
  OASTitlebar,
  OASTrafficLights,
  type TitlebarSize,
  type TitlebarWindowAction,
  type TrafficLightAction,
} from './workbench/titlebar/index.js'
export type {
  TitlebarProps,
  TitlebarTitleChangeDetail,
  TitlebarWindowActionDetail,
  TitlebarEventMap,
} from './workbench/titlebar/index.js'
export { OASStatusbar, OASStatusbarItem, type StatusbarItemStatus } from './workbench/statusbar/index.js'
export type {
  StatusbarProps,
  StatusbarItemProps,
  StatusbarItemClickDetail,
  StatusbarItemEventMap,
} from './workbench/statusbar/index.js'
export {
  OASInspector,
  OASInspectorTabs,
  OASInspectorSection,
  OASInspectorRow,
  type InspectorTabItem,
} from './workbench/inspector/index.js'
export type {
  InspectorProps,
  InspectorTabsProps,
  InspectorSectionProps,
  InspectorRowProps,
  InspectorTabsChangeDetail,
  InspectorSectionToggleDetail,
  InspectorRowResetDetail,
  InspectorEventMap,
} from './workbench/inspector/index.js'
export {
  OASActionBar,
  OASActionBarButton,
  OASActionBarWell,
  OASStatisticWell,
  OASTaskProgressWell,
  OASTransportWell,
  OASMusicWell,
  type ActionBarTheme,
} from './workbench/action-bar/index.js'
export type {
  ActionBarProps,
  ActionBarButtonProps,
  ActionBarWellProps,
  StatisticWellProps,
  TaskProgressWellProps,
  TransportWellProps,
  TransportSeekDetail,
  MusicWellProps,
  ActionBarActionDetail,
  ActionBarCancelDetail,
  ActionBarEventMap,
} from './workbench/action-bar/index.js'
export {
  OASFloatingPanel,
  type FloatingPanelActionSource,
  type FloatingPanelActivateDetail,
  type FloatingPanelActivateSource,
  type FloatingPanelBeforeCloseDetail,
  type FloatingPanelCloseReason,
  type FloatingPanelMoveDetail,
  type FloatingPanelOpenChangeDetail,
  type FloatingPanelResizeDetail,
  type FloatingPanelTransformSource,
  type PanelRect,
  type ResizeEdge,
} from './workbench/floating-panel/index.js'
export type { FloatingPanelProps, FloatingPanelEventMap } from './workbench/floating-panel/index.js'

import './form/input/index.js'
import './form/textarea/index.js'
import './form/checkbox/index.js'
import './form/radio/index.js'
import './form/switch/index.js'
import './form/picker/index.js'
import './form/slider/index.js'
import './form/knob/index.js'
import './form/input-number/index.js'
import './form/rate/index.js'
import './form/select/index.js'
import './form/auto-complete/index.js'
import './form/combobox/index.js'
import './form/cascader/index.js'
import './form/tree-select/index.js'
import './form/mentions/index.js'
import './form/form/index.js'
import './form/form-item/index.js'
import './form/form-list/index.js'
import './form/array-table/index.js'
import './form/questionnaire/index.js'
import './form/schema-form/index.js'
import './form/calendar/index.js'
import './form/date-picker/index.js'
import './form/time-picker/index.js'
import './form/upload/index.js'
import './form/transfer/index.js'
// 能力包必须先于组件注册：customElements.define 会同步升级 DOM 中已有元素，元素构造时读能力注册表
import './form/color-picker/designer/index.js'
import './form/color-picker/index.js'
import './form/toggle-button/index.js'
import './form/toggle-group/index.js'
import './form/pin-input/index.js'
import './form/password-strength/index.js'
import './form/dynamic-input/index.js'
import './form/chips-input/index.js'
import './form/dynamic-tags/index.js'
import './form/editable/index.js'
import './form/segmented/index.js'
import './form/swatch/index.js'
import './form/number-keyboard/index.js'
import './form/code-button/index.js'
import './form/image-picker/index.js'
import './form/image-cropper/index.js'
import './form/matrix/index.js'
import './form/rank/index.js'
export { OASInput } from './form/input/oas-input.js'
export { OASTextarea } from './form/textarea/oas-textarea.js'
export { OASCheckbox, OASCheckboxGroup } from './form/checkbox/index.js'
export { OASRadio, OASRadioGroup } from './form/radio/index.js'
export { OASSwitch } from './form/switch/oas-switch.js'
export { OASPicker, type PickerItem, type PickerColumn, type PickerChangeDetail } from './form/picker/index.js'
export { OASSlider } from './form/slider/oas-slider.js'
export { OASKnob } from './form/knob/oas-knob.js'
export type { KnobSize, KnobInteraction, KnobAxis, KnobIndicator } from './form/knob/oas-knob.js'
export { OASInputNumber } from './form/input-number/oas-input-number.js'
export { OASRate } from './form/rate/oas-rate.js'
export { OASSelect, OASOption, type Option } from './form/select/index.js'
export { OASAutoComplete } from './form/auto-complete/oas-auto-complete.js'
export { OASCombobox } from './form/combobox/oas-combobox.js'
export { OASCascader } from './form/cascader/oas-cascader.js'
export { OASTreeSelect } from './form/tree-select/oas-tree-select.js'
export { OASMentions } from './form/mentions/oas-mentions.js'
export { OASForm } from './form/form/oas-form.js'
export { parseNamePath } from './form/form/oas-form.js'
export { OASFormItem } from './form/form-item/oas-form-item.js'
export { OASFormList } from './form/form-list/oas-form-list.js'
export { OASArrayTable } from './form/array-table/index.js'
export { OASQuestionnaire, type QuestionnaireStep } from './form/questionnaire/index.js'
export { OASSchemaForm, type JsonSchema, type PlanNode } from './form/schema-form/index.js'
export { OASCalendar } from './form/calendar/oas-calendar.js'
export { OASDatePicker } from './form/date-picker/oas-date-picker.js'
export { OASTimePicker } from './form/time-picker/oas-time-picker.js'
export { OASUpload } from './form/upload/oas-upload.js'
export { OASTransfer, type TransferItem } from './form/transfer/index.js'
export { OASColorPicker } from './form/color-picker/oas-color-picker.js'
export { OASToggleButton } from './form/toggle-button/oas-toggle-button.js'
export {
  OASToggleGroup,
  OASToggleItem,
  type ToggleItem,
} from './form/toggle-group/index.js'
export { OASPinInput } from './form/pin-input/oas-pin-input.js'
export {
  OASPasswordStrength,
  scorePassword,
  type PasswordScoreFn,
} from './form/password-strength/oas-password-strength.js'
export { OASDynamicInput } from './form/dynamic-input/oas-dynamic-input.js'
export { OASChipsInput } from './form/chips-input/oas-chips-input.js'
export { OASDynamicTags } from './form/dynamic-tags/oas-dynamic-tags.js'
export { OASEditable } from './form/editable/oas-editable.js'
export { OASSegmented, type SegmentedOption } from './form/segmented/index.js'
export { OASSwatch, OASSwatchGroup } from './form/swatch/index.js'
export { OASNumberKeyboard } from './form/number-keyboard/oas-number-keyboard.js'
export { OASCodeButton } from './form/code-button/oas-code-button.js'
export { OASImagePicker } from './form/image-picker/oas-image-picker.js'
export { OASImageCropper } from './form/image-cropper/oas-image-cropper.js'
export { OASMatrix, type MatrixRow, type MatrixColumn, type MatrixMode, type MatrixValue } from './form/matrix/index.js'
export { OASRank, type RankOption, type RankAction } from './form/rank/index.js'

import './feedback/message/index.js'
import './feedback/notification/index.js'
import './feedback/toast/index.js'
import './feedback/snackbar/index.js'
import './feedback/backdrop/index.js'
// 能力包必须先于组件注册（同上：define 同步升级已有元素）
import './feedback/modal/prompt/index.js'
import './feedback/modal/index.js'
import './feedback/confirm/index.js'
import './feedback/drawer/index.js'
import './feedback/bottom-sheet/index.js'
import './feedback/popconfirm/index.js'
import './feedback/alert/index.js'
import './feedback/notice-bar/index.js'
import './feedback/pull-refresh/index.js'
import './feedback/progress/index.js'
import './feedback/loading-bar/index.js'
import './feedback/spin/index.js'
import './feedback/skeleton/index.js'
import './feedback/empty/index.js'
import './feedback/result/index.js'
import './feedback/tooltip/index.js'
// 能力包必须先于组件注册（同上）
import './feedback/popover/contextmenu/index.js'
import './feedback/popover/index.js'
import './feedback/hover-card/index.js'
import './feedback/offline/index.js'
import './feedback/page-loading/index.js'
export {
  OASMessage,
  message,
  destroyAll as destroyAllMessage,
  type MessageType,
  type MessageHandle,
  type MessageOptions,
  type MessageUpdateOptions,
} from './feedback/message/index.js'
export {
  OASNotification,
  notification,
  destroyAll as destroyAllNotification,
  type NotificationType,
  type NotificationOptions,
} from './feedback/notification/index.js'
export {
  OASToast,
  toast,
  destroyAll as destroyAllToast,
  type ToastType,
  type ToastOptions,
  type ToastPosition,
  type ToastPromiseOptions,
  type ToastAction,
} from './feedback/toast/index.js'
export { OASSnackbar } from './feedback/snackbar/index.js'
export { OASBackdrop } from './feedback/backdrop/index.js'
export {
  OASModal,
  modal,
  destroyAll as destroyAllModal,
  type ModalVariant,
  type ModalHandle,
  type ModalOptions,
} from './feedback/modal/index.js'
export {
  confirm,
  destroyAll as destroyAllConfirm,
  type ConfirmOptions,
} from './feedback/confirm/index.js'
export {
  OASDrawer,
  drawer,
  destroyAll as destroyAllDrawer,
  type DrawerHandle,
  type DrawerOptions,
} from './feedback/drawer/index.js'
export { OASBottomSheet } from './feedback/bottom-sheet/index.js'
export { OASPopconfirm } from './feedback/popconfirm/oas-popconfirm.js'
export { OASAlert } from './feedback/alert/oas-alert.js'
export { OASNoticeBar, type NoticeBarType } from './feedback/notice-bar/oas-notice-bar.js'
export { OASPullRefresh } from './feedback/pull-refresh/oas-pull-refresh.js'
export { OASProgress } from './feedback/progress/oas-progress.js'
export {
  OASLoadingBar,
  loadingBar,
  destroyAll as destroyAllLoadingBar,
} from './feedback/loading-bar/index.js'
export { OASSpin } from './feedback/spin/oas-spin.js'
export { OASSkeleton } from './feedback/skeleton/oas-skeleton.js'
export { OASSkeletonItem } from './feedback/skeleton/oas-skeleton-item.js'
export { OASEmpty } from './feedback/empty/oas-empty.js'
export { OASResult } from './feedback/result/oas-result.js'
export { OAStooltip } from './feedback/tooltip/oas-tooltip.js'
export { OASPopover } from './feedback/popover/oas-popover.js'
export { OASHoverCard } from './feedback/hover-card/oas-hover-card.js'
export { OASOffline } from './feedback/offline/oas-offline.js'
export { OASPageLoading } from './feedback/page-loading/oas-page-loading.js'

import './overlay/share-sheet/index.js'
import './overlay/curtain/index.js'
import './overlay/drag/index.js'
export { OASShareSheet, type ShareSheetChannel } from './overlay/share-sheet/oas-share-sheet.js'
export { OASCurtain } from './overlay/curtain/oas-curtain.js'
export { OASDrag } from './overlay/drag/index.js'
export type { DragAxis, DragEndDetail, DragEndPhase, DragPosition } from './overlay/drag/oas-drag.js'

import './navigation/menu/index.js'
import './navigation/dropdown/index.js'
import './navigation/contextmenu/index.js'
import './navigation/command/index.js'
import './navigation/menubar/index.js'
import './navigation/navigation-menu/index.js'
import './navigation/toolbar/index.js'
import './navigation/app-bar/index.js'
import './navigation/speed-dial/index.js'
import './navigation/breadcrumb/index.js'
import './navigation/back-top/index.js'
import './navigation/anchor/index.js'
import './navigation/tour/index.js'
import './navigation/bottom-navigation/index.js'
import './navigation/index-bar/index.js'
import './navigation/stepper/index.js'
import './navigation/steps/index.js'
import './navigation/pagination/index.js'
// 能力包必须先于组件注册（同上）
import './navigation/tabs/manager/index.js'
import './navigation/tabs/index.js'
import './navigation/affix/index.js'
import './navigation/page-header/index.js'
import './navigation/float-button/index.js'
import './navigation/sidenav/index.js'
export { OASMenu, OASMenuItem, OASMenuGroup, OASMenuDivider, type MenuItem } from './navigation/menu/index.js'
export {
  OASDropdown,
  OASDropdownItem,
  OASDropdownGroup,
  OASDropdownDivider,
} from './navigation/dropdown/index.js'
export {
  OASContextMenu,
  OASContextMenuItem,
  OASContextMenuGroup,
  OASContextMenuDivider,
} from './navigation/contextmenu/index.js'
export { OASCommand, OASCommandItem, type CommandItem } from './navigation/command/index.js'
export {
  OASMenubar,
  OASMenubarItem,
  OASMenubarGroup,
  OASMenubarDivider,
  type MenubarItem,
} from './navigation/menubar/index.js'
export {
  OASNavigationMenu,
  OASNavigationMenuItem,
  OASNavigationMenuGroup,
  type NavItem,
} from './navigation/navigation-menu/index.js'
export {
  OASToolbar,
  OASToolbarToggle,
  OASToolbarToggleItem,
  OASToolbarSeparator,
  OASToolbarInput,
  OASScopeBar,
  type ToolbarToggleItem,
  type ScopeBarItem,
} from './navigation/toolbar/index.js'
export { OASAppBar, type AppBarPosition } from './navigation/app-bar/index.js'
export { OASSpeedDial, type SpeedDialAction } from './navigation/speed-dial/oas-speed-dial.js'
export {
  OASBreadcrumb,
  OASBreadcrumbItem,
  OASBreadcrumbSeparator,
  type BreadcrumbItem,
} from './navigation/breadcrumb/index.js'
export { OASBackTop } from './navigation/back-top/oas-back-top.js'
export {
  OASAnchor,
  OASAnchorItem,
  OASAnchorTarget,
  type AnchorItem,
  type ScrollBlock,
} from './navigation/anchor/index.js'
export { OASTour, type TourStep } from './navigation/tour/index.js'
export {
  OASBottomNavigation,
  OASBottomNavigationItem,
  type BottomNavItem,
} from './navigation/bottom-navigation/index.js'
export {
  OASIndexBar,
  type IndexBarItem,
  type IndexBarSection,
} from './navigation/index-bar/index.js'
export { OASStepper, OASStepperPanel, type StepperStep } from './navigation/stepper/index.js'
export { OASSteps, type StepItem } from './navigation/steps/index.js'
export { OASPagination } from './navigation/pagination/oas-pagination.js'
export { OASTabs, OASTabPanel } from './navigation/tabs/index.js'
export { OASAffix } from './navigation/affix/oas-affix.js'
export { OASPageHeader } from './navigation/page-header/oas-page-header.js'
export { OASFloatButton } from './navigation/float-button/oas-float-button.js'
// oas-sidenav：Light-DOM 增强型站点导航链接树（SSR 由 render.ts 直出，见组件内注释）
export { OASSidenav } from './navigation/sidenav/oas-sidenav.js'
export { renderSidenavHtml, renderSidenavStyleTag, SIDENAV_STYLE } from './navigation/sidenav/render.js'
export type { SidenavItem } from './navigation/sidenav/render.js'

import './data/card/index.js'
import './data/avatar/index.js'
import './data/avatar-group/index.js'
import './data/image/index.js'
import './data/image-group/index.js'
import './data/qrcode/index.js'
import './data/barcode/index.js'
import './data/scanner/index.js'
import './data/signature/index.js'
import './data/watermark/index.js'
import './data/collapse/index.js'
import './data/collapsible/index.js'
import './data/descriptions/index.js'
import './data/timeline/index.js'
import './data/list/index.js'
import './data/kanban/index.js'
import './data/scheduler/index.js'
import './data/gantt/index.js'
import './data/resource/index.js'
import './data/carousel/index.js'
import './data/tree/index.js'
// 能力包必须先于组件注册（同上）
import './data/table/edit/index.js'
import './data/table/index.js'
import './data/table/structural-render/index.js'
import './data/table/auto-height/index.js'
import './data/virtual-list/index.js'
import './data/json-viewer/index.js'
import './data/diff-viewer/index.js'
import './data/countdown/index.js'
import './data/relative-time/index.js'
import './data/statistic/index.js'
import './data/ellipsis/index.js'
import './data/marquee/index.js'
import './data/number-animation/index.js'
import './data/gradient-text/index.js'
import './data/chart/index.js'
import './data/map/index.js'
import './data/code/index.js'
import './data/equation/index.js'
import './data/log/index.js'
import './data/comment/index.js'
import './data/highlight/index.js'
import './data/swipe-cell/index.js'
import './data/rolling-text/index.js'
import './data/barrage/index.js'

import './conversation/bubble/index.js'
import './conversation/attachment/index.js'
import './conversation/citation/index.js'
import './conversation/message-scroller/index.js'
import './conversation/marker/index.js'
import './conversation/message-row/index.js'
import './conversation/message-actions/index.js'
import './conversation/tool-call/index.js'
import './conversation/prompt-input/index.js'
export { OASCard } from './data/card/oas-card.js'
export { OASAvatar } from './data/avatar/oas-avatar.js'
export { OASAvatarGroup } from './data/avatar-group/oas-avatar-group.js'
export { OASImage } from './data/image/oas-image.js'
export { OASImageGroup } from './data/image-group/oas-image-group.js'
export { OASQRCode } from './data/qrcode/index.js'
export {
  encodeQR,
  matrixToPath,
  encodeDataCodewords,
  rsEncode,
  QR_TOO_LONG_ERROR,
  type QRResult,
  type QrMode,
  type QrErrorCorrection,
} from './data/qrcode/index.js'
export { OASBarcode } from './data/barcode/index.js'
export {
  encodeBarcode,
  gs1CheckDigit,
  BarcodeEncodeError,
  BARCODE_FORMATS,
  type BarcodeFormat,
  type InvalidReason,
  type EncodeResult,
  type TextSegment,
} from './data/barcode/index.js'
export { OASScanner } from './data/scanner/index.js'
export type { ScanErrorCode } from './data/scanner/index.js'
export { OASSignature } from './data/signature/index.js'
export { OASWatermark, textTileDataUri } from './data/watermark/index.js'
export { OASCollapse, OASCollapseItem } from './data/collapse/index.js'
export { OASCollapsible } from './data/collapsible/index.js'
export { OASDescriptions, OASDescriptionsItem } from './data/descriptions/index.js'
export { OASTimeline, OASTimelineItem } from './data/timeline/index.js'
export { OASList, OASListItem } from './data/list/index.js'
export {
  OASKanban,
  type KanbanColumn,
  type KanbanCard,
  type KanbanCardRenderer,
  type KanbanChangeDetail,
} from './data/kanban/index.js'
export {
  OASScheduler,
  eventsToIcs,
  type IcsExportOptions,
  type SchedulerEvent,
  type SchedulerEventsChangeDetail,
  type SchedulerEventClickDetail,
  type SchedulerDayClickDetail,
  type SchedulerRemindDetail,
  type SchedulerRepeat,
  type SchedulerView,
} from './data/scheduler/index.js'
export {
  OASGantt,
  computeVariance,
  type GanttTask,
  type GanttResource,
  type GanttBaselineVariance,
  type GanttDependency,
  type GanttScale,
  type GanttTaskClickDetail,
  type GanttTaskChangeDetail,
  type GanttProgressChangeDetail,
  type GanttTasksChangeDetail,
  type GanttExpandChangeDetail,
  type GanttHistoryChangeDetail,
  type GanttScaleChangeDetail,
  type GanttTaskRenderDetail,
  type GanttReparentDetail,
  type GanttDependenciesChangeDetail,
  type GanttSelectionChangeDetail,
  type GanttTaskAddDetail,
  type GanttRescheduleDetail,
} from './data/gantt/index.js'
export {
  OASResource,
  levelResources,
  exportResourceCalendars,
  importResourceCalendars,
  computeUtilization,
  suggestAssignments,
  buildSkillMatrix,
  type ResourceItem,
  type ResourceTask,
  type ResourceScale,
  type ResourceTaskClickDetail,
  type ResourceTasksChangeDetail,
  type ResourceOverloadEntry,
  type ResourceOverloadDetail,
  type LevelResourcesOptions,
  type ResourceCalendarFile,
  type ResourceCalendarEntry,
  type UtilizationOptions,
  type UtilizationPeriod,
  type ResourceUtilization,
  type UtilizationReport,
  type SkillMatrix,
  type AssignmentSuggestion,
} from './data/resource/index.js'
export { OASCarousel } from './data/carousel/oas-carousel.js'
export { OASTree, type TreeNode } from './data/tree/index.js'
export { OASTable, type TableColumn, type SortOrder } from './data/table/index.js'
export {
  OASVirtualList,
  computeVirtualWindow,
  type VirtualWindow,
  type ScrollToIndexAlign,
  type ScrollToIndexOptions,
} from './data/virtual-list/index.js'
export {
  OASDiffViewer,
  buildDiffRows,
  buildSplitRows,
  diffLines,
  inlineSegments,
  layoutRows,
  layoutSplitRows,
  splitLines,
  type DiffFoldRow,
  type DiffHunk,
  type DiffLayout,
  type DiffLine,
  type DiffLineRow,
  type DiffOp,
  type DiffSegment,
  type DiffStats,
  type SplitLayout,
  type SplitLineRow,
  type SplitRow,
  type DiffViewerChangeDetail,
  type DiffViewerHunkToggleDetail,
} from './data/diff-viewer/index.js'
export {
  OASJsonViewer,
  buildJsonTree,
  collectAncestorPaths,
  encodeJsonPath,
  flattenVisible,
  parseJsonPath,
  searchJson,
  serializeJson,
  serializeValue,
  type JsonKind,
  type JsonNode,
  type JsonRow,
  type JsonValue,
  type JsonViewerToggleDetail,
  type JsonViewerExpandedChangeDetail,
  type JsonViewerSearchChangeDetail,
  type JsonViewerParseErrorDetail,
  type JsonViewerCopyDetail,
} from './data/json-viewer/index.js'
export { OASCountdown, formatDuration } from './data/countdown/oas-countdown.js'
export { OASRelativeTime } from './data/relative-time/oas-relative-time.js'
export { OASStatistic } from './data/statistic/oas-statistic.js'
export { OASEllipsis } from './data/ellipsis/oas-ellipsis.js'
export { OASMarquee } from './data/marquee/index.js'
export { OASRollingText, formatRollingValue } from './data/rolling-text/index.js'
export type { RollingTextColumn } from './data/rolling-text/oas-rolling-text.js'
export {
  OASBarrage,
  estimateBarrageWidth,
  resolveBarrageGap,
  resolveBarrageMaxActive,
  resolveBarrageSpeed,
  resolveBarrageTracks,
} from './data/barrage/index.js'
export type { BarrageItemDetail, BarrageItemInput, BarrageItemOptions } from './data/barrage/oas-barrage.js'
export { OASNumberAnimation } from './data/number-animation/index.js'
export { OASGradientText } from './data/gradient-text/index.js'
export { OASChart } from './data/chart/oas-chart.js'
export type {
  ChartType,
  ChartDatum,
  ChartSeries,
  ChartData,
  ChartOptions,
} from './data/chart/oas-chart.js'
export { OASMap } from './data/map/index.js'
export type { MapRegionClickDetail, MapValues, GeoFeatureCollection, MapInsetConfig } from './data/map/index.js'
export { OASCode, highlightLine } from './data/code/index.js'
export type { CodeLanguage } from './data/code/oas-code.js'
export { OASEquation, renderLatex } from './data/equation/index.js'
export { OASLog } from './data/log/oas-log.js'
export { OASComment } from './data/comment/oas-comment.js'
export { OASHighlight } from './data/highlight/oas-highlight.js'
export { OASSwipeCell } from './data/swipe-cell/oas-swipe-cell.js'

export { OASBubble } from './conversation/bubble/oas-bubble.js'
export type {
  BubbleVariant,
  BubbleReaction,
  BubbleReactionsSide,
  BubbleReactionsAlign,
} from './conversation/bubble/oas-bubble.js'
export { OASAttachment } from './conversation/attachment/oas-attachment.js'
export type { AttachmentState, AttachmentSize } from './conversation/attachment/oas-attachment.js'
export { OASAttachmentGroup } from './conversation/attachment/oas-attachment-group.js'
export { OASCitation } from './conversation/citation/oas-citation.js'
export type {
  CitationClickDetail,
  CitationOpenChangeDetail,
  CitationSource,
  CitationVariant,
} from './conversation/citation/oas-citation.js'
export { OASMessageScroller } from './conversation/message-scroller/oas-message-scroller.js'
export type {
  ScrollerDefaultPosition,
  MessageScrollerState,
  MessageScrollerVisibility,
} from './conversation/message-scroller/oas-message-scroller.js'
export { OASMarker } from './conversation/marker/oas-marker.js'
export { OASMessageRow } from './conversation/message-row/oas-message-row.js'
export type { MessageRowStatus } from './conversation/message-row/oas-message-row.js'
export { OASMessageActions } from './conversation/message-actions/oas-message-actions.js'
export type {
  MessageAction,
  MessageActionDetail,
  MessageActionTone,
} from './conversation/message-actions/oas-message-actions.js'
export { OASToolCall } from './conversation/tool-call/oas-tool-call.js'
export type { ToolCallStatus, ToolCallToggleDetail } from './conversation/tool-call/oas-tool-call.js'
export { OASPromptInput } from './conversation/prompt-input/oas-prompt-input.js'
export type {
  PromptInputSuggestion,
  PromptInputSubmitDetail,
  PromptInputSuggestionDetail,
} from './conversation/prompt-input/oas-prompt-input.js'

import './commerce/price/index.js'
import './commerce/submit-bar/index.js'
import './commerce/goods-action/index.js'
import './commerce/coupon/index.js'
import './commerce/sku/index.js'
import './commerce/address/index.js'
import './commerce/invoice/index.js'
import './commerce/ecard/index.js'
import './commerce/category/index.js'
import './commerce/time-select/index.js'
import './commerce/cart/index.js'
import './commerce/order-card/index.js'
import './commerce/product-card/index.js'
import './commerce/filter/index.js'
import './commerce/goods-list/index.js'
import './commerce/search-bar/index.js'
import './commerce/logistics/index.js'
import './commerce/order-list/index.js'
import './commerce/member-card/index.js'
export { OASPrice } from './commerce/price/oas-price.js'
export { OASSubmitBar } from './commerce/submit-bar/oas-submit-bar.js'
export type { SubmitBarDetail } from './commerce/submit-bar/oas-submit-bar.js'
export { OASGoodsAction } from './commerce/goods-action/oas-goods-action.js'
export type {
  GoodsActionButton,
  GoodsActionDetail,
  GoodsActionItem,
} from './commerce/goods-action/oas-goods-action.js'
export { OASCoupon } from './commerce/coupon/oas-coupon.js'
export type {
  CouponData,
  CouponInput,
  CouponOpenChangeDetail,
  CouponSelectDetail,
  CouponStatus,
} from './commerce/coupon/oas-coupon.js'
export { OASSku } from './commerce/sku/oas-sku.js'
export type {
  SkuChangeDetail,
  SkuItem,
  SkuSpecGroup,
  SkuSpecValue,
} from './commerce/sku/oas-sku.js'
export { OASAddress } from './commerce/address/index.js'
export type { AddressEntry, AddressMode, AddressRegion } from './commerce/address/oas-address.js'
export { OASInvoice } from './commerce/invoice/index.js'
export type {
  InvoiceContent,
  InvoiceSavedTitle,
  InvoiceType,
  InvoiceValue,
} from './commerce/invoice/oas-invoice.js'
export { OASECard } from './commerce/ecard/index.js'
export type { ECard, ECardSelection } from './commerce/ecard/oas-ecard.js'
export { OASCategory } from './commerce/category/index.js'
export type { CategoryItem, CategoryNode } from './commerce/category/oas-category.js'
export { OASTimeSelect } from './commerce/time-select/index.js'
export type { TimeSlot, TimeSelectMode, TimeSelectValue } from './commerce/time-select/oas-time-select.js'
export { OASCart } from './commerce/cart/index.js'
export type {
  CartChangeDetail,
  CartDeleteMode,
  CartItem,
  CartItemClickDetail,
  CartItemsSnapshot,
  CartRemoveDetail,
} from './commerce/cart/oas-cart.js'
export { OASOrderCard } from './commerce/order-card/index.js'
export type {
  OrderCardItem,
  OrderStatusMap,
  OrderStatusStyle,
  OrderStatusTone,
  OrderToggleDetail,
} from './commerce/order-card/oas-order-card.js'
export { OASProductCard } from './commerce/product-card/index.js'
export type { ProductCardLayout } from './commerce/product-card/oas-product-card.js'
export { OASFilter } from './commerce/filter/index.js'
export type {
  FilterChangeDetail,
  FilterConditions,
  FilterGroup,
  FilterGroupOption,
  FilterOpenDetail,
  FilterPanel,
  FilterSortOption,
} from './commerce/filter/oas-filter.js'
export { OASGoodsList } from './commerce/goods-list/index.js'
export type { GoodsItem, GoodsItemClickDetail, GoodsListLayout } from './commerce/goods-list/oas-goods-list.js'
export { OASSearchBar } from './commerce/search-bar/index.js'
export type { SearchDetail, CancelDetail } from './commerce/search-bar/oas-search-bar.js'
export { OASLogistics } from './commerce/logistics/index.js'
export type {
  LogisticsStep,
  LogisticsStepState,
  LogisticsToggleDetail,
} from './commerce/logistics/oas-logistics.js'
export { OASOrderList } from './commerce/order-list/index.js'
export type { OrderTab, OrderTabChangeDetail } from './commerce/order-list/oas-order-list.js'
export { OASMemberCard } from './commerce/member-card/index.js'
export type { MemberCardVariant } from './commerce/member-card/oas-member-card.js'

import './framework/config-provider/index.js'
import './framework/app/index.js'
import './framework/theme-editor/index.js'
export { OASConfigProvider } from './framework/config-provider/oas-config-provider.js'
export { OASApp } from './framework/app/oas-app.js'
export { OASThemeEditor } from './framework/theme-editor/index.js'
