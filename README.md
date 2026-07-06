# Анкетирование студентов

## Запуск с PostgreSQL

1. Создайте базу данных PostgreSQL, например `student_surveys`.
2. Скопируйте `.env.example` в `.env`.
3. Укажите реальные параметры подключения:

```env
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=student_surveys
PGUSER=postgres
PGPASSWORD=your_password
PORT=8000
```

Можно вместо отдельных параметров использовать одну строку:

```env
DATABASE_URL=postgres://postgres:your_password@127.0.0.1:5432/student_surveys
```

4. Установите зависимости и запустите сервер:

```bash
npm install
npm start
```

Сервер автоматически создаст нужные таблицы при старте.
