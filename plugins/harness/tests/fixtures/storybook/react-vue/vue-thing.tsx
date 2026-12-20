import { defineComponent } from "vue";

export const VueThing = defineComponent({
  props: { label: { type: String, required: true } },
  setup: (props) => () => <span>{props.label}</span>
});
