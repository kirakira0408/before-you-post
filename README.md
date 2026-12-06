# 📷 Before You Post

**发照片前，先看看它泄露了什么。** 一张普通照片的文件里，可能藏着你家的 GPS 坐标、拍摄时间、你的名字、相机序号，甚至一张没裁剪过的预览图。Before You Post 把这些"看不见的信号"找出来、用白话解释，再一键清除。
支持 **中文 / English / Bahasa Melayu**。全部在浏览器里完成，**照片不会上传**。

**Live demo：** https://kirakira0408.github.io/before-you-post/ — 打开就能用，不用 login。
**Source：** https://github.com/kirakira0408/before-you-post

## Hackathon 声明（Signal in the Noise）

| 项目 | 说明 |
|---|---|
| **Starter code** | 没有。所有代码都是比赛期间从零写的。 |
| **Libraries / frameworks** | 没有第三方库。纯 HTML + CSS + 原生 JavaScript。EXIF / HEIC 解析器是自己写的（`js/exif.js`）。只用浏览器自带 API（Canvas、File、Web Share）。本地服务器 `serve.js` 和测试只用 Node.js 内置模块。 |
| **AI tools** | **Claude Code（Anthropic）**：用来生成解析器、风险判断、界面、三语文案、测试和这份 README。团队负责定题目和需求、审核输出，并用浏览器和手机实际测试。 |
| **Kiro** | 没有使用。 |
| **Sample data** | Demo 照片由 `js/sample.js` 在浏览器里画出来。名字 "Alex Tan"、相机序号、门牌 "23 Jalan Mawar 5" 都是虚构的。GPS 坐标是公共地点（Taman Tasik Titiwangsa 公园），不是任何人的住址。 |

## 谁面临风险？

- **在 Mudah / Carousell / Facebook Marketplace 卖二手东西的人**：在家拍家具，照片带着家里的坐标。
- **晒孩子照片的父母**：坐标会透露学校、补习班和家的位置。
- **任何用"文件 / Document"方式传照片、发电邮或上传到论坛的人**：隐藏资料会原封不动跟着过去。

## Spot → Understand → Respond

1. **Spot**：读出 13 类隐藏资料，包括 GPS（附离线的"最近城镇"和精确度）、海拔、拍摄方向、拍摄时间、名字、相机序号、手机型号、编辑软件、隐藏文字、XMP、IPTC、厂商私有资料，以及**隐藏的预览图**。
2. **Understand**：每项资料按高、中、低风险排序，配一句白话说明风险在哪里。
3. **Respond**
   - **🧹 一键清除**：把像素画到新的画布上再重新输出，所有隐藏资料都会去掉。清除后会**重新检查一次**，确认剩下 0 项。
   - **🖌️ 手动打码**：框选门牌、车牌、人脸，清除时一起做强马赛克。
   - **👀 画面检查清单**：门牌、车牌、校服、地址标签、倒影、地标。
   - **🔧 关闭相机定位的教学**（Android / iPhone）。

## Creativity：裁剪了也没用

很多手机会在文件里另存一张小预览图（EXIF thumbnail）。**你把门牌裁掉了，预览图可能还是原图。** 本工具会把这张藏着的图挖出来，和你看到的照片并排显示。如果两张形状不一样，就会警告"你裁掉的部分可能还在预览图里"。点「🛋️ 出售沙发」demo 就能看到。

## 支持格式

JPG、PNG、WebP、HEIC（iPhone 原图）。HEIC 在所有浏览器都能读出隐藏资料；在 iPhone Safari 上还能直接清除。在显示不了 HEIC 的浏览器里，工具会告诉你其他清除方法。

> 💡 很多手机 App 和网站上传照片时已经会自动去掉 GPS，但用"文件 / Document"方式传送、发电邮或上传到部分网站时不会。用这个工具可以在发出去之前确认一次。

## 怎么跑

```powershell
node serve.js            # http://localhost:5174
node tests/exif.test.js  # 17 个测试
```

## 文件

| 文件 | 作用 |
|---|---|
| `js/exif.js` | 零依赖 EXIF 读取器（JPEG / PNG / WebP / HEIC）和写入器（用来生成 demo 照片和测试） |
| `js/risk.js` | 把资料转成风险项目，并做离线的"最近城镇"判断 |
| `js/i18n.js` | 三语文案 |
| `js/sample.js` | 在浏览器里生成 demo 照片 |
| `js/app.js` | 界面：上传、显示结果、打码、清除、下载和分享 |
| `tests/exif.test.js` | 读写往返、GPS 正负号、PNG / HEIC 容器、坏文件不崩溃、风险等级、三语完整 |

> 本工具只检查文件里的隐藏资料，画面里看得到的东西仍要你自己留意。
