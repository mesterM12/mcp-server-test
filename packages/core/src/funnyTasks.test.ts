import { describe, expect, it } from "vitest";
import { FunnyTaskService, TaskNotFoundError, defaultFunnyTasks } from "./funnyTasks";
import * as CoreExports from "./index";

describe("FunnyTaskService", () => {
  it("returns deterministic random tasks", () => {
    const service = new FunnyTaskService([
      { id: "a", title: "A", difficulty: "easy", completed: false },
      { id: "b", title: "B", difficulty: "medium", completed: false }
    ]);

    expect(service.getRandomTask().id).toBe("a");
    expect(service.getRandomTask().id).toBe("b");
    expect(service.getRandomTask().id).toBe("a");
  });

  it("completes idempotently", () => {
    const service = new FunnyTaskService([
      { id: "a", title: "A", difficulty: "easy", completed: false }
    ]);

    expect(service.completeTask({ id: "a" }).completed).toBe(true);
    expect(service.completeTask({ id: "a" }).completed).toBe(true);
  });

  it("throws on missing task", () => {
    const service = new FunnyTaskService();
    expect(() => service.completeTask({ id: "missing" })).toThrowError(TaskNotFoundError);
  });

  it("lists tasks as copies", () => {
    const service = new FunnyTaskService();
    const tasks = service.listTasks();
    expect(tasks.length).toBeGreaterThan(0);
    tasks[0]!.completed = true;
    expect(service.listTasks()[0]!.completed).toBe(false);
  });

  it("throws when no tasks are available", () => {
    const service = new FunnyTaskService([]);
    expect(() => service.getRandomTask()).toThrowError(/No tasks available/);
  });

  it("exports defaults and public index", () => {
    expect(defaultFunnyTasks.length).toBeGreaterThan(0);
    expect(CoreExports.FunnyTaskService).toBeTypeOf("function");
  });
});
