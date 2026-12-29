# 汽车个人博物馆

一个本地运行的私人汽车展馆。上传同一辆车的多张照片，由视觉模型给出品牌、车型和年份区间的候选，确认或修改后入库，每辆车拥有一页白墙展厅。

## 本地运行

需要 Node.js 20.19+ 或 22.12+。

```bash
npm install
npm start
```

打开 http://127.0.0.1:3000 ，使用演示账号登录：

- 用户名：`demo`
- 密码：`museum123`

## 配置视觉识别

服务器只从环境变量读取视觉模型密钥。

```bash
export VISION_API_KEY=你的密钥
npm start
```

可选环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VISION_BASE_URL` | `https://api.openai.com/v1` | 兼容 OpenAI Chat Completions 格式的接口地址 |
| `VISION_MODEL` | `gpt-4o-mini` | 支持图片输入的模型名称 |
| `VISION_TIMEOUT_MS` | `60000` | 识别请求超时时间（毫秒） |
| `PORT` | `3000` | 服务端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `DATA_DIR` | `./data` | 车辆档案和照片的保存位置 |

未设置 `VISION_API_KEY` 时网站仍可运行，页面会提示识别暂不可用，可手动填写车辆信息。常见车型的通史来自内置资料，也可以在展厅中自行编辑。

## 测试

```bash
npm test
```

测试使用本地模拟的识别接口，不需要真实密钥。

## 项目结构

- `server/`：Express 后端，负责登录、照片保存、识别调用和车辆档案。
- `web/`：React 前端，由 Vite 构建。
- `test/`：接口测试。

本项目仅供本地演示使用，演示账号是固定的。
