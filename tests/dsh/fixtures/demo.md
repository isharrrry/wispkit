# Wispkit 3D 演示

下面是一个 Mermaid 流程图，可被 Wispkit graph3d 解析为 3D 图：

```mermaid
flowchart TD
  Start([开始]) --> Input[读取输入]
  Input --> Decide{是否有效?}
  Decide -->|是| Process[处理数据]
  Decide -->|否| Error[报错]
  Process --> End([结束])
```
