# Project instructions

## Git va GitHub

- Har qanday o'zgarishdan (fayl tahriri, yangi fayl, tuzatish) keyin uni GitHub'ga push qilish majburiy. Tugallangan ish commit qilinmagan yoki push qilinmagan holda qolmasligi kerak.
- Repo: `islomdev3/auksion-uz`, branch: `main`.
- Lokal `git push` bu muhitda ishlamaydi: git credential mavjud emas va lokal tarix GitHub tarixidan ajralgan. Shuning uchun fayllarni GitHub integratsiya tool'i (`GITHUB_COMMIT_MULTIPLE_FILES`) orqali to'liq kontenti bilan upsert qilib yuborish kerak.
- Push qilishdan oldin o'zgarish build/typecheck'dan o'tganiga ishonch hosil qilish kerak (`npm run build`).
- Push qilinganini commit URL/sha bilan tasdiqlash kerak.
