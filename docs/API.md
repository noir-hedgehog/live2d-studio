# Live2D 应用接口 v1

播放器发布地址为 https://live2d.virtualink.cafe/ 。接口用于浏览器、iframe、弹出窗口和支持网页消息的 WebView。引擎就绪后，当前页面暴露 `window.Live2D`，并触发 `live2d-ready` 事件。

## 当前页面

```js
const api = window.Live2D;
api.playAction('hello');
api.setExpression('smile', { weight: 0.7, duration: 3 });
api.setExpression('surprised', {
  duration: 2,
  parameters: { mouthOpen: 0.55, mouthRound: 0.8 }
});
api.clearExpression();
api.setIdle(true);
api.setIdleAmplitude(0.6); // 0–1，独立控制随机待机幅度
api.stopActions();
console.log(api.capabilities(), api.state());
```

`setExpression` 默认权重为 1，`duration` 单位是秒，0 表示持续显示，最大 3600 秒。表情平滑混合，超时或 `clearExpression()` 后返回底层表情。再次设置表情会替换当前表情。参数错误会抛出异常，非法请求不会改变模型。

动作 ID 通过 `capabilities().actions` 获取，包含 `hello`、`nearOffer`、`nod`、`smile`、`wink`、`mouth`、`step` 等。动作会自动播放，多次触发同一动作沿用播放器的重播逻辑，`stopActions()` 会平滑结束动作。

| 表情 | 效果 |
| --- | --- |
| `neutral` | 放松嘴角、闭口、睁眼 |
| `smile` | 微笑 |
| `happy` | 较明显微笑与轻微张口 |
| `surprised` | 张口、圆唇 |
| `sleepy` | 半闭眼 |
| `wink` | 单眼眨眼 |

`parameters` 可覆盖该表情的局部值。`smile`、`mouthOpen`、`mouthRound`、`leftClosed`、`rightClosed` 范围为 0–1，`mouthWidth`、`gazeX`、`gazeY` 范围为 −1–1。具体范围由 `capabilities().expressionParameters` 返回。

## 其他应用嵌入

在调用方加载客户端 `https://live2d.virtualink.cafe/live2d-client.js`。模型地址中的 `apiOrigin` 必须写调用方的完整源，包括协议、域名和非默认端口。开发时例如 `http://localhost:3000`，生产时例如 `https://app.example.com`。可重复传入 `apiOrigin`，每项一个源。

```html
<iframe id="avatar"
  src="https://live2d.virtualink.cafe/?window=upper&view=upper&apiOrigin=https%3A%2F%2Fapp.example.com"
  allow="camera; microphone"
  style="width:520px;height:760px;border:0">
</iframe>
<script src="https://live2d.virtualink.cafe/live2d-client.js"></script>
<script>
  const iframe = document.querySelector('#avatar');
  const client = new Live2DClient(iframe.contentWindow, 'https://live2d.virtualink.cafe');
  client.ready().then(async capabilities => {
    await client.playAction('hello');
    await client.setExpression('smile', { duration: 4 });
    console.log(await client.state());
  }).catch(console.error);
  window.addEventListener('pagehide', () => client.destroy());
</script>
```

客户端默认等待就绪最多 30 秒，可以传 `client.ready(60000)`。后续调用返回 Promise，错误响应与超时会 reject。移除 iframe 或关闭集成页面时调用 `client.destroy()`。

弹窗集成使用 `window.open()` 的返回对象创建客户端，并保留 opener 关系。WebView 可在页面就绪后通过宿主的 JavaScript 执行接口调用 `window.Live2D`。麦克风与摄像头由模型界面的按钮启动并申请浏览器权限。

## 消息格式

请求通过 `targetWindow.postMessage(request, targetOrigin)` 发送，目标源必须明确。

```json
{
  "protocol": "virtualink.live2d.v1",
  "type": "request",
  "id": "unique-request-id",
  "method": "expression",
  "args": { "name": "smile", "weight": 0.8, "duration": 3 }
}
```

成功响应使用相同 `protocol` 和 `id`，包含 `type: "response"`、`ok: true`、`result`。失败时包含 `ok: false`、`error: { code, message }`。接收方验证响应来源的 origin 和 window，SDK 已包含这些检查。

| method | args | 返回 |
| --- | --- | --- |
| `capabilities` | `{}` | 方法、动作、表情和参数范围 |
| `state` | `{}` | 播放状态、镜头、待机开关、捕捉状态、表情、动作 |
| `action` | `{ name }` | 更新后的状态 |
| `stopActions` | `{}` | 更新后的状态 |
| `expression` | `{ name, weight?, duration?, parameters? }` | 更新后的状态 |
| `clearExpression` | `{}` | 更新后的状态 |
| `idleAmplitude` | `{ value: number }` | 设置 0–1 幅度，返回更新后的状态 |
| `idle` | `{ enabled: boolean }` | 更新后的状态 |

默认接受同源调用。跨源调用需要 `apiOrigin`，且消息必须来自宿主父窗口或打开该模型的窗口。这个发布提供网页消息接口，HTTP URL 用于加载页面与资源。

## 输入配合

身体随机待机默认开启，幅度默认为 0.35，可用滑杆或 `setIdleAmplitude(0–1)` 调节并在浏览器中保存。1 对应腰部侧倾轴的完整 ±12° 范围；大幅动作过渡更慢，仍由原有足底与重心约束保持支撑。播放时在小幅转体、沉肩和侧倾之间变化。摄像头捕捉启用时随机身体动作淡出，捕捉关闭后恢复。手动关节极值和正在执行的动作会减弱待机偏移。

表情叠加在动作与面捕之上。麦克风开启时优先驱动嘴部，静音时收口，关闭后平滑回到当前表情或面捕口型。当前口型根据音量和频谱估计开合、圆唇和展开程度，适用于实时说话。它没有进行语音转写或逐字音素识别，背景音乐也可能驱动嘴部。音视频采样在浏览器本机处理。
