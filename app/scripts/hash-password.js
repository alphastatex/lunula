import readline from "node:readline";
import { hashPassword } from "../src/auth.js";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: true,
});

process.stdout.write("Пароль: ");
rl._writeToOutput = () => {};

rl.once("line", (password) => {
  rl.close();
  if (!password) {
    console.error("\nПустой пароль не подходит.");
    process.exit(1);
  }
  console.log("\nADMIN_PASSWORD_HASH=" + hashPassword(password));
  console.log("Скопируй строку в env. Пароль в файл не сохраняй.");
});
