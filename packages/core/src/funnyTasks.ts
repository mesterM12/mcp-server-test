import { z } from "zod";

export const FunnyTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  completed: z.boolean()
});

export type FunnyTask = z.infer<typeof FunnyTaskSchema>;

export const CompleteTaskInputSchema = z.object({
  id: z.string().min(1)
});

export type CompleteTaskInput = z.infer<typeof CompleteTaskInputSchema>;

export class TaskNotFoundError extends Error {
  constructor(id: string) {
    super(`Task ${id} does not exist. It probably escaped.`);
    this.name = "TaskNotFoundError";
  }
}

const seedTasks: FunnyTask[] = [
  { id: "task-1", title: "Convince the rubber duck to approve your PR", difficulty: "easy", completed: false },
  { id: "task-2", title: "Refactor code while balancing a spoon", difficulty: "medium", completed: false },
  { id: "task-3", title: "Debug the bug that only appears on Fridays", difficulty: "hard", completed: false }
];

export class FunnyTaskService {
  #tasks: FunnyTask[];
  #cursor = 0;

  constructor(initialTasks: FunnyTask[] = seedTasks) {
    this.#tasks = initialTasks.map((task) => ({ ...task }));
  }

  listTasks(): FunnyTask[] {
    return this.#tasks.map((task) => ({ ...task }));
  }

  getRandomTask(): FunnyTask {
    if (this.#tasks.length === 0) {
      throw new Error("No tasks available");
    }
    // Deterministic round-robin so tests stay stable.
    const task = this.#tasks[this.#cursor % this.#tasks.length];
    this.#cursor += 1;
    return { ...task! };
  }

  completeTask(input: CompleteTaskInput): FunnyTask {
    const parsed = CompleteTaskInputSchema.parse(input);
    const target = this.#tasks.find((task) => task.id === parsed.id);

    if (!target) {
      throw new TaskNotFoundError(parsed.id);
    }

    target.completed = true;
    return { ...target };
  }
}

export const defaultFunnyTasks = seedTasks.map((task) => ({ ...task }));
