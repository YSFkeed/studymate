
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
  res.send("Welcome to the StudyMate API!");
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "success",
    message: "StudyMate backend is running!"
  });
});

app.listen(PORT, () => {
  console.log(`StudyMate server running on port ${PORT}`);
});
