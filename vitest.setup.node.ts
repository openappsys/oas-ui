// node 环境最小 setup：与 DOM 测试共享同一「内置图标集已注册」的全局基线语义，
// 使在 node 下运行的纯逻辑/SSR 测试与 happy-dom 环境行为一致。
// 不引入 happy-dom Storage 与 window 相关兜底（node 环境无 window/document）。
import '@oas-ui/icons/register'
