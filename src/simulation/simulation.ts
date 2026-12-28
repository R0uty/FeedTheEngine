export type Command = { type: 'rename_factory'; name: string };

export type CommandResult = { ok: true } | { ok: false; reason: 'name_empty' };

/** Plain JSON-serializable data: this is what a save file will hold. */
export interface SimulationState {
  tick: number;
  factoryName: string;
}

interface QueuedCommand {
  command: Command;
  onResult: ((result: CommandResult) => void) | undefined;
}

export class Simulation {
  readonly #state: SimulationState = { tick: 0, factoryName: 'Manufactorum' };
  #queue: QueuedCommand[] = [];

  get state(): Readonly<SimulationState> {
    return this.#state;
  }

  enqueue(command: Command, onResult?: (result: CommandResult) => void): void {
    this.#queue.push({ command, onResult });
  }

  /** Applies queued commands without advancing time. While paused, this is the only step that runs. */
  applyCommands(): void {
    const queue = this.#queue;
    this.#queue = [];
    for (const { command, onResult } of queue) {
      const result = this.#apply(command);
      onResult?.(result);
    }
  }

  tick(): void {
    this.applyCommands();
    this.#state.tick += 1;
  }

  #apply(command: Command): CommandResult {
    switch (command.type) {
      case 'rename_factory': {
        const name = command.name.trim();
        if (name === '') return { ok: false, reason: 'name_empty' };
        this.#state.factoryName = name;
        return { ok: true };
      }
    }
  }
}
