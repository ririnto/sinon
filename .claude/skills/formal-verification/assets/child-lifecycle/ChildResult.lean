import Std

namespace ChildResult

inductive Signal where
  | interrupt | terminate
  deriving DecidableEq, Repr

inductive Result where
  | spawnError | exitCode (code : Int) | unexpectedSignal
  deriving DecidableEq, Repr

def remember (first : Option Signal) (signal : Signal) : Option Signal :=
  first.orElse (fun _ => some signal)

def replay (first : Option Signal) (signals : List Signal) : Option Signal :=
  signals.foldl remember first

theorem preservesFirst (first : Signal) (signals : List Signal) :
    replay (some first) signals = some first := by
  induction signals with
  | nil => rfl
  | cons signal rest ih => simpa [replay, remember, List.foldl] using ih

theorem remembersHead (signals : List Signal) :
    replay none signals = signals.head? := by
  cases signals with
  | nil => rfl
  | cons first rest =>
      exact preservesFirst first rest

def finish (spawnFailed : Bool) (first : Option Signal) (code : Option Int) : Result :=
  if spawnFailed then .spawnError
  else
    match first, code with
    | some .interrupt, _ => .exitCode 130
    | some .terminate, _ => .exitCode 143
    | none, some value => .exitCode value
    | none, none => .unexpectedSignal

theorem spawnFailureWins (signals : List Signal) (code : Option Int) :
    finish true (replay none signals) code = .spawnError := by
  simp [finish]

theorem firstInterruptWins (signals : List Signal) (code : Option Int) :
    finish false (replay none (.interrupt :: signals)) code = .exitCode 130 := by
  rw [remembersHead]
  rfl

theorem firstTerminateWins (signals : List Signal) (code : Option Int) :
    finish false (replay none (.terminate :: signals)) code = .exitCode 143 := by
  rw [remembersHead]
  rfl

theorem unmodifiedExitCode (code : Int) :
    finish false (replay none []) (some code) = .exitCode code := rfl

theorem missingExitCodeFails :
    finish false (replay none []) none = .unexpectedSignal := rfl

#print axioms remembersHead
#print axioms spawnFailureWins
#print axioms firstInterruptWins
#print axioms firstTerminateWins
#print axioms unmodifiedExitCode
#print axioms missingExitCodeFails

end ChildResult
