# Agent Hub

One system of agents with a hub that talks to people and hands their requests to the right agent.

## Language

### Garden

**Species**:
A kind of plant that the garden planner knows: its names, grown size, light needs, seasons and **Look**. Every **Species** has one **Form**.
_Avoid_: Plant type, item, model

**Plant**:
One or more pieces of a **Species** standing in a bed, a hedge or alone as a tree of one garden.
_Avoid_: Species, object

**Form**:
The broad kind of a **Species**: tree, shrub, perennial or grass.
_Avoid_: Type, category

**Look**:
How a **Species** is drawn in the 3D garden, so that a person recognises it without a label.
_Avoid_: Model, texture, skin

**Shape**:
A way to build a **Look**, such as a rosette of leaves or a tuft of blades. Many **Species** share one **Shape** and differ in its settings.
_Avoid_: Form, template, builder

**Season State**:
One of four states of a **Look** in a year: leaves, bloom, autumn or winter.
_Avoid_: Season, phase

**Starter Species**:
A **Species** that comes with the system. Once an admin changes it, a new version of the system leaves it alone.
_Avoid_: Default, seed, built-in

**Hidden Species**:
A **Species** that nobody can choose any more, but that gardens planted with it still show.
_Avoid_: Deleted, archived, inactive

**Variety**:
A cultivar named after its **Species**, such as 'Limelight'. It changes only the name of a **Plant**: size and **Look** come from the **Species**.
_Avoid_: Subspecies, version

**Approximate Look**:
The general shape of a **Form**, drawn for a **Plant** whose **Species** is not known or has no **Look** of its own.
_Avoid_: Placeholder, fallback
