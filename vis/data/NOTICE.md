# 传感器样本、标注与模型导出

Vis 是独立、非商业的技术科普项目。文献、数据集、厂商及开源项目的名称用于标注出处。每章的「原理与资料」列出了该章的原始资料和假设。

## nuScenes

前四章的相机、标定、激光雷达、人工标注和相关派生可视化使用同一帧 nuScenes 样本。数据来自 Motional 的 nuScenes，经 OpenMMLab 的 [MMDetection3D 演示](https://github.com/open-mmlab/mmdetection3d/tree/fe25f7a51d36e3702f961e198894580d83c4387b/demo) 和站主原有研究项目整理。数据集与派生数据受 [nuScenes 数据集条款](https://www.nuscenes.org/terms-of-use) 和 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 限制。复用时请注明来源和修改，遵守非商业及相同方式共享要求。未在本站重新分发 MMDetection3D 源代码。

Holger Caesar et al., [nuScenes, A multimodal dataset for autonomous driving](https://arxiv.org/abs/1903.11027), CVPR 2020.

- 样本 ID 为 `ca9a282c9e77460f8360f564131a8af5`。雷达帧 ID 为 `9d9bf11fb0e144c8b446d54a8a00184f`。
- 六张相机原图、雷达的 34,688 条记录、标定矩阵和核验文件来自 [LSS 实验数据目录](https://github.com/hova88/lss-explained/tree/b4ebd8fa5225f6afe5ed7bc2352da1504d7c53c1/public/data)。原始路径以该项目的根目录为基准。本站加载时添加 `/vis` 前缀。
- `nuscenes-boxes.json` 由 [PointPillars 实验](https://github.com/hova88/pointpillars-explained/tree/ed6a6cfb6776891e87532315c8628a7f845baa37) 将同一帧的 69 个标注框从全局坐标变换到原始雷达坐标。三维自车、道路、动态示例和教学滤波器由本站构造。
- 抽取、投影、分柱、渲染、体素化、着色和叠加标记用于演示。原始 SHA-256 见 `manifest.json` 和 `rig.json`。`alignment.json` 保留原实验的几何核验记录。

## Lift, Splat, Shoot

`model-features.json` 和 `model-artifacts.json` 是 [原实验的计算导出](https://github.com/hova88/lss-explained/blob/b4ebd8fa5225f6afe5ed7bc2352da1504d7c53c1/EVIDENCE.md)，分别保存半精度特征和车辆分割等证据。由 [NVIDIA Lift-Splat-Shoot](https://github.com/nv-tlabs/lift-splat-shoot/tree/2903467c91ee9c12f0917a12c22ab1f04e607ae0) 及其 `model525000.pt` 在固定样本上计算。原代码及检查点受 NVIDIA 相应条款约束，仅用于非商业研究与评估。本站不含该代码、检查点或其他驾驶模型参数。浏览器只执行几何变换、数值汇总与模拟。

Jonah Philion and Sanja Fidler, [Lift, Splat, Shoot](https://arxiv.org/abs/2008.05711), ECCV 2020.

## 其他素材

车型、几何场景、交互和解说由本站制作。旁白由 [Kokoro v1.1](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 的普通话通用声线离线合成，[Apache 2.0 授权声明](../audio/KOKORO-LICENSE.txt)。三维引擎、排版字体和 Markdown 渲染器的授权文件见站点的 `assets` 目录。
