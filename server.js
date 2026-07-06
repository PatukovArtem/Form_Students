import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const __dirname = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 8000);

const loadEnvFile = async () => {
  try {
    const env = await readFile(join(__dirname, ".env"), "utf8");

    env.split("\n").forEach((line) => {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith("#")) {
        return;
      }

      const [key, ...valueParts] = trimmed.split("=");
      const value = valueParts.join("=").replace(/^["']|["']$/g, "");

      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    });
  } catch {
    // .env is optional; environment variables can be provided by the shell.
  }
};

await loadEnvFile();

if (!process.env.DATABASE_URL && !process.env.PGPASSWORD) {
  console.error("Для подключения к PostgreSQL нужно задать пароль или DATABASE_URL.");
  console.error("Скопируй .env.example в .env и укажи реальные PGDATABASE/PGUSER/PGPASSWORD.");
  process.exit(1);
}

const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PGHOST || "127.0.0.1",
        port: Number(process.env.PGPORT || 5432),
        database: process.env.PGDATABASE || "student_surveys",
        user: process.env.PGUSER || process.env.USER,
        password: process.env.PGPASSWORD || "",
      },
);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
};

const json = (response, statusCode, payload) => {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
};

const readJsonBody = (request) =>
  new Promise((resolve, reject) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk;
    });

    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
  });

const createId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const migrate = async () => {
  await pool.query(`
    create table if not exists surveys (
      id text primary key,
      title text not null,
      completed boolean not null default false,
      created_at timestamptz not null default now(),
      completed_at timestamptz
    );

    create table if not exists questions (
      id text primary key,
      survey_id text not null references surveys(id) on delete cascade,
      position integer not null,
      type text not null check (type in ('single', 'multiple', 'text')),
      title text not null
    );

    create table if not exists answers (
      id text primary key,
      question_id text not null references questions(id) on delete cascade,
      position integer not null,
      text text not null
    );

    create table if not exists submissions (
      id text primary key,
      survey_id text not null references surveys(id) on delete cascade,
      submitted_at timestamptz not null default now()
    );

    create table if not exists submission_answers (
      id text primary key,
      submission_id text not null references submissions(id) on delete cascade,
      question_id text not null references questions(id) on delete cascade,
      value text not null
    );
  `);
};

const getSurveyById = async (id) => {
  const surveyResult = await pool.query(
    `select id, title, completed, created_at as "createdAt", completed_at as "completedAt"
     from surveys
     where id = $1`,
    [id],
  );

  const survey = surveyResult.rows[0];

  if (!survey) {
    return null;
  }

  const questionsResult = await pool.query(
    `select id, type, title
     from questions
     where survey_id = $1
     order by position`,
    [id],
  );

  const answersResult = await pool.query(
    `select a.question_id as "questionId", a.text
     from answers a
     join questions q on q.id = a.question_id
     where q.survey_id = $1
     order by q.position, a.position`,
    [id],
  );

  const submissionsResult = await pool.query(
    `select id, submitted_at as "submittedAt"
     from submissions
     where survey_id = $1
     order by submitted_at`,
    [id],
  );

  const submissionAnswersResult = await pool.query(
    `select sa.submission_id as "submissionId", sa.question_id as "questionId", sa.value
     from submission_answers sa
     join submissions s on s.id = sa.submission_id
     where s.survey_id = $1
     order by s.submitted_at, sa.id`,
    [id],
  );

  const answersByQuestion = new Map();
  answersResult.rows.forEach((answer) => {
    const answers = answersByQuestion.get(answer.questionId) || [];
    answers.push(answer.text);
    answersByQuestion.set(answer.questionId, answers);
  });

  const questionIndexById = new Map();
  survey.questions = questionsResult.rows.map((question, index) => {
    questionIndexById.set(question.id, index);
    return {
      id: question.id,
      type: question.type,
      title: question.title,
      answers: answersByQuestion.get(question.id) || [],
    };
  });

  const valuesBySubmission = new Map();
  submissionAnswersResult.rows.forEach((answer) => {
    const values = valuesBySubmission.get(answer.submissionId) || {};
    const questionIndex = questionIndexById.get(answer.questionId);

    if (questionIndex !== undefined) {
      const question = survey.questions[questionIndex];
      const currentValue = values[questionIndex];

      if (question.type === "multiple") {
        values[questionIndex] = [...(Array.isArray(currentValue) ? currentValue : []), answer.value];
      } else {
        values[questionIndex] = answer.value;
      }
    }

    valuesBySubmission.set(answer.submissionId, values);
  });

  survey.submissions = submissionsResult.rows.map((submission) => ({
    id: submission.id,
    submittedAt: submission.submittedAt,
    answers: survey.questions.map((question, index) => ({
      type: question.type,
      value: valuesBySubmission.get(submission.id)?.[index] ?? (question.type === "multiple" ? [] : ""),
    })),
  }));

  return survey;
};

const listSurveys = async () => {
  const result = await pool.query(`
    select s.id,
           s.title,
           s.completed,
           s.created_at as "createdAt",
           s.completed_at as "completedAt",
           count(distinct q.id)::int as "questionCount"
    from surveys s
    left join questions q on q.survey_id = s.id
    group by s.id
    order by s.created_at desc
  `);

  return result.rows.map((survey) => ({
    ...survey,
    questions: Array.from({ length: survey.questionCount }, () => ({})),
  }));
};

const createSurvey = async (payload) => {
  const id = createId();
  const questions = Array.isArray(payload.questions) ? payload.questions : [];
  const client = await pool.connect();

  try {
    await client.query("begin");
    await client.query("insert into surveys (id, title) values ($1, $2)", [id, payload.title || "Без названия"]);

    for (const [questionIndex, question] of questions.entries()) {
      const questionId = createId();

      await client.query(
        "insert into questions (id, survey_id, position, type, title) values ($1, $2, $3, $4, $5)",
        [questionId, id, questionIndex, question.type, question.title || "Вопрос"],
      );

      if (question.type !== "text") {
        const answers = Array.isArray(question.answers) ? question.answers : [];

        for (const [answerIndex, answerText] of answers.entries()) {
          await client.query("insert into answers (id, question_id, position, text) values ($1, $2, $3, $4)", [
            createId(),
            questionId,
            answerIndex,
            answerText,
          ]);
        }
      }
    }

    await client.query("commit");
    return getSurveyById(id);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
};

const addSubmission = async (surveyId, payload) => {
  const survey = await getSurveyById(surveyId);

  if (!survey) {
    return null;
  }

  const submissionId = createId();
  const client = await pool.connect();

  try {
    await client.query("begin");
    await client.query("insert into submissions (id, survey_id) values ($1, $2)", [submissionId, surveyId]);

    for (const [questionIndex, question] of survey.questions.entries()) {
      const submittedAnswer = payload.answers?.[questionIndex]?.value;
      const values = Array.isArray(submittedAnswer) ? submittedAnswer : [submittedAnswer].filter(Boolean);

      for (const value of values) {
        await client.query("insert into submission_answers (id, submission_id, question_id, value) values ($1, $2, $3, $4)", [
          createId(),
          submissionId,
          question.id,
          value,
        ]);
      }
    }

    await client.query("update surveys set completed = true, completed_at = now() where id = $1", [surveyId]);
    await client.query("commit");
    return getSurveyById(surveyId);
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
};

const handleApi = async (request, response, url) => {
  if (request.method === "GET" && url.pathname === "/api/surveys") {
    json(response, 200, await listSurveys());
    return true;
  }

  if (request.method === "POST" && url.pathname === "/api/surveys") {
    json(response, 201, await createSurvey(await readJsonBody(request)));
    return true;
  }

  const surveyMatch = url.pathname.match(/^\/api\/surveys\/([^/]+)$/);
  if (request.method === "GET" && surveyMatch) {
    const survey = await getSurveyById(decodeURIComponent(surveyMatch[1]));
    json(response, survey ? 200 : 404, survey || { error: "Survey not found" });
    return true;
  }

  const submissionMatch = url.pathname.match(/^\/api\/surveys\/([^/]+)\/submissions$/);
  if (request.method === "POST" && submissionMatch) {
    const survey = await addSubmission(decodeURIComponent(submissionMatch[1]), await readJsonBody(request));
    json(response, survey ? 201 : 404, survey || { error: "Survey not found" });
    return true;
  }

  return false;
};

const serveStatic = async (request, response, url) => {
  const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const safePath = normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(__dirname, safePath);
  const type = mimeTypes[extname(filePath)] || "application/octet-stream";

  try {
    await readFile(filePath);
    response.writeHead(200, { "Content-Type": type });
    createReadStream(filePath).pipe(response);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
};

try {
  await migrate();
} catch (error) {
  console.error("Не удалось подключиться к PostgreSQL.");
  console.error("Проверь .env или переменные DATABASE_URL/PGHOST/PGDATABASE/PGUSER/PGPASSWORD.");
  console.error(error.message);
  process.exit(1);
}

createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  try {
    if (url.pathname.startsWith("/api/") && (await handleApi(request, response, url))) {
      return;
    }

    await serveStatic(request, response, url);
  } catch (error) {
    console.error(error);
    json(response, 500, { error: "Server error" });
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Server is running at http://127.0.0.1:${port}`);
});
