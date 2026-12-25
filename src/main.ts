import './style.css';
import { App } from './ui/App';

const app = new App();
app.boot();

// 调试 / 冒烟测试钩子：在控制台中可通过 window.__chemLab 访问应用实例
(window as unknown as { __chemLab?: App }).__chemLab = app;
