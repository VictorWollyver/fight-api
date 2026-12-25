import { buildApp } from "./app";

const app = buildApp();

const PORT = Number(process.env.PORT ?? 3001);

app.listen({ port: PORT, host: "0.0.0.0" }).then(() => {
	console.log(`Server running on port ${PORT}`);
});
