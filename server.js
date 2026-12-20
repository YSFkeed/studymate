
const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Serve StudyMate frontend files
app.use(express.static(__dirname));

// API health check
app.get("/api/health", (req, res) => {
  res.json({
    status: "success",
    message: "StudyMate backend is running!"
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`StudyMate running on port ${PORT}`);
});
