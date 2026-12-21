# 缓存旁路模式

读请求先查缓存。命中就返回，未命中再查数据库，并将结果写入缓存。

## 读取商品

```python
def get_product(product_id):
    key = f"product:{product_id}"
    item = cache.get(key)
    if item is None:
        item = db.find(product_id)
        if item is not None:
            cache.set(key, item, ttl=300)
    return item
```

## 哪些操作会访问数据库？

| 操作 | 数据库 | 缓存 |
| --- | --- | --- |
| 读取命中 | 跳过 | 读取 |
| 读取未命中 | 查询商品 | 写入结果 |
| 更新商品 | 提交变更 | 删除旧值 |

## 更新后的第一次读取

旧值删除后，下一次读取会从数据库加载新值。并发读写仍可能短暂读到旧数据。
