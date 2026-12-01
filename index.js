import app from "./app.js";
const PORT = Number(process.env.PORT || 5013);
app.listen(PORT, () => console.log(`India Voice API running on http://localhost:${PORT}`));
