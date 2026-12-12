# Master's Grades

## Starting from WSL or Linux

Go to the `mcybers-grade-tracker` folder and run:

```bash
bash init.sh
```

Open [http://localhost:8765](http://localhost:8765) in your browser. To stop the app, press Ctrl+C. It requires Python 3.9 or later and does not use any external packages. If the port is already in use, run `bash init.sh --port 8766` and open [http://localhost:8766](http://localhost:8766).

If you prefer Docker, run `docker compose up --build` from the same folder and open [http://localhost:8765](http://localhost:8765). The Compose configuration publishes the app on localhost only. Docker Compose and an internet connection are required to download the Python image the first time. Do not change the port binding to expose the app to an untrusted network; it has no authentication and uses HTTP.

## Recording grades and trying out targets

- **Select courses** to show only the subjects you are taking. The choice is remembered, and hidden courses keep their saved grades; save pending changes before hiding a course.
- Enter grades out of 10 and click **Save grades**. Commas and periods are both accepted; a blank field means pending, while zero is a grade.
- The app shows the possible final range for pending items and the minimum grade needed for targets of 5, 7, 9, or a custom target. You can also assume a grade for the remaining pending items. Minimum grades round up to two decimals and are based on the unrounded weighted grade.
- Some courses (AS, MALW, CSMAGT, and BLOCKCHAIN) can be broken down into sub-items. Enter the overall grade or the detailed breakdown; only the active mode counts.
- For CSMAGT, at least 80% attendance is required for the 10% attendance component. The guide does not specify how attendance percentage converts into a grade.

## Data

Both methods save grades in `data/notas.sqlite3`, alongside this file, together with your course selection. To back up the data or move it to another computer, close the app and copy the `data` folder.

## Course guides

| Course | Assessment |
|---|---|
| AS | Two tests, 20% each. Project 30% and SecDevOps lab 30%. The project is weighted as follows: content 40%, presentation 30%, and knowledge/questions 30%. |
| CSMAGT | Reports of equal weight, worth 60% in total. Peer assessment 20%, attendance 10%, and debates/participation 10%. Minimum attendance: 80%. |
| DPROT | Final exam 40%; lab assignments and reports 60%. |
| MALW | Exam 30%, lab 20% (can be broken down into four individual lab grades), project 30%, and presentations 20%. |
| NS | Midterm 30%, final exam 40%, attendance and in-class performance 10%, and assignments 20%. |
| TMA | Midterm 20%, final exam 30%, lab/project 40%, and participation 10%. |
| BLOCKCHAIN | Midterm 50% (test 30% + short exam 20%), lab 10%, and project 40%. |
