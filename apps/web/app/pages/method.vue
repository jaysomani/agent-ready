<script setup lang="ts">
useSeoMeta({ title: 'How the Agent-Ready Score works', description: 'The tasks, the scoring weights and what counts as a blocker.' });
</script>

<template>
  <div class="reading">
    <h1>How the score works</h1>
    <p>A browser agent, driven by a language model, opens the site in a fresh headless Chrome and tries three tasks. Each task gets 3 attempts so one unlucky run does not decide the score.</p>
    <h2>Tasks</h2>
    <ul>
      <li><b>Find pricing</b>: reach the page that lists prices or plans.</li>
      <li><b>Sign up</b>: open the sign-up form and fill in name, email and password. The form is never submitted: all form posts are blocked in the browser.</li>
      <li><b>Add to cart / start trial</b>: add a product to the cart, or open the free trial flow. Payment details are never entered.</li>
    </ul>
    <h2>Score out of 100</h2>
    <ul>
      <li><b>Completion (60)</b>: share of attempts that reached the goal, checked on the page itself, not just the agent's word.</li>
      <li><b>Efficiency (20)</b>: steps taken compared with a human baseline (2 for pricing, 4 for sign-up, 3 for cart or trial).</li>
      <li><b>Blockers (20)</b>: points off for a captcha (8), a cookie wall (4), a pop-up with no way to close it (4), and buttons with no text label (up to 4).</li>
    </ul>
    <h2>Limits</h2>
    <p>Agents fail for their own reasons too. That is why every failure has a replay and the step where it got stuck, so anyone can check. Bot protection is reported as a finding; we never try to get around it.</p>
    <p>Think your score is wrong? Fix it and re-test, or get in touch and we'll look at the replay with you.</p>
  </div>
</template>
