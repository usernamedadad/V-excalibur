# Python 类与对象

对象拥有属性和行为。下面保留代码、注释和缩进，便于在画布中讲解。

## 1. 定义类

```python
class Student:
    def __init__(self, name, age):
        # 创建对象时初始化属性
        self.name = name
        self.age = age

    def study(self, course):
        print(f"{self.name} 正在学习 {course}")

student = Student("小明", 18)
student.study("Python")
```

## 2. 重要概念

| 概念 | 作用 | 示例 |
|---|---|---|
| 类 | 定义结构和行为 | Student |
| 属性 | 保存对象的数据 | name / age |
| 方法 | 描述对象的行为 | study(course) |

- 保留原有代码内容
- 画布上的图文可以分组移动
  - 标题、正文、代码各有层级

> 原文与画布分别保存，排版不会自动总结或补充事实。
