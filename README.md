# Morphoroid

写真を複数選ぶと、AIで隣同士をぬるっとつないだ動画を作ります。

- 使う人がそれぞれ自分の fal.ai APIキーを入れて使います（料金は各自の fal.ai アカウントから）。
- キーはその人のブラウザにだけ保存され、このサイトのサーバーには送られません。

## Vercelに公開

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/mayukiiwata/morphoroid)

公開URL: Vercelで自動デプロイ


## お試しキーワード（任意）

Vercelの環境変数に `FAL_KEY`（オーナーのキー）、`TRIAL_CODE`（キーワード）、`TRIAL_DAILY_LIMIT`（1日の回数、既定3）とUpstashを設定すると、キーを持たない人が写真2枚で1回だけ試せます。キーはサーバー（api/trial.js）の中だけで使われます。
