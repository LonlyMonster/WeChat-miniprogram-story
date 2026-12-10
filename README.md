# story
亲子故事小程序

服务端首次启动或更新依赖后，在项目根目录运行 `npm ci --omit=dev` 安装拼音词典。
服务启动时会自动为故事、画格及分镜记录补充可空的读音字段。旧故事读取时按需注音，无需重新生成图片。

书架封面缩略图依赖 Python 3 和 Pillow。用运行服务的 Python 环境执行
`python -m pip install Pillow`（Linux 可使用 `python3`）。若 Pillow 装在虚拟环境中，
请将 `STORY_COVER_PYTHON` 设为该环境的 Python 可执行文件路径。
