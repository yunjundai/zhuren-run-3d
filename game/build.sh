#!/bin/sh
# 把 src/main.js 和 three.js 打包壓縮成 game.js
# 需要：npm i three esbuild（在 game/ 底下或上一層）
npx esbuild src/main.js --bundle --minify --format=iife --target=es2020 --outfile=game.js
